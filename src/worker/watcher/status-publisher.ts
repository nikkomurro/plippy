import type { ShownGame } from '../../shared/api';
import { MINUTE } from '../../shared/time';
import {
  DiscordError,
  type Activity,
  type DiscordClient,
  type DiscordTokens,
} from '../integrations/discord';
import { toActivity } from './activity';
import type { DiscordConnection, PostedStatus } from './record';

/** Discord drops a status by itself if it isn't posted anew now and then. */
const REPOST_AFTER = 15 * MINUTE;
const RENEW_BEFORE_EXPIRY = MINUTE;

/** Makes Discord show the right game, with as few requests as possible. */
export class StatusPublisher {
  readonly #client: DiscordClient;
  readonly #applicationId: string;
  readonly #save: () => Promise<void>;

  /** `save` has to store the connection. It's called as soon as Discord has replaced its tokens. */
  constructor(client: DiscordClient, applicationId: string, save: () => Promise<void>) {
    this.#client = client;
    this.#applicationId = applicationId;
    this.#save = save;
  }

  /** Updates `connection` along the way. If Discord fails, its `problem` says so and the next call
   *  tries again. */
  async publish(connection: DiscordConnection, game: ShownGame | null): Promise<void> {
    if (!connection.tokens) return;
    try {
      await this.#synchronize(connection, connection.tokens, game);
      connection.problem = '';
    } catch (error) {
      if (!(error instanceof DiscordError)) throw error;
      console.error('Publishing failed:', error.message);
      connection.problem = error.message;
    }
  }

  async #synchronize(
    connection: DiscordConnection,
    tokens: DiscordTokens,
    game: ShownGame | null,
  ): Promise<void> {
    const activity = game && toActivity(game, this.#applicationId);
    const { posted } = connection;
    const isFresh = posted !== null && Date.now() - posted.postedAt < REPOST_AFTER;
    const isUpToDate = posted
      ? isFresh && posted.activity === JSON.stringify(activity)
      : activity === null;

    if (isUpToDate) {
      // Renewing even while nothing changes is how a sign-in that ended in Discord gets noticed.
      if (tokens.expiresAt < Date.now()) await this.#renewTokens(connection, tokens);
    } else if (!activity) {
      if (posted) await this.#end(connection, posted);
      connection.posted = null;
    } else if (!posted || !isFresh || !(await this.#update(connection, posted, activity))) {
      await this.#post(connection, activity);
      // Ending the old status only now keeps the profile from going blank in between.
      if (posted) await this.#end(connection, posted).catch(ignoreDiscordError);
    }
  }

  async #post(connection: DiscordConnection, activity: Activity): Promise<void> {
    const token = await this.#withTokens(connection, (tokens) =>
      this.#client.setStatus(tokens, activity),
    );
    connection.posted = { token, activity: JSON.stringify(activity), postedAt: Date.now() };
  }

  /** Returns false when Discord no longer knows this status, so it has to be posted again. */
  async #update(
    connection: DiscordConnection,
    posted: PostedStatus,
    activity: Activity,
  ): Promise<boolean> {
    try {
      const token = await this.#withTokens(connection, (tokens) =>
        this.#client.setStatus(tokens, activity, posted.token),
      );
      connection.posted = { ...posted, token, activity: JSON.stringify(activity) };
      return true;
    } catch (error) {
      if (isStatusGone(error)) return false;
      throw error;
    }
  }

  async #end(connection: DiscordConnection, posted: PostedStatus): Promise<void> {
    try {
      await this.#withTokens(connection, (tokens) => this.#client.endStatus(tokens, posted.token));
    } catch (error) {
      if (!isStatusGone(error)) throw error;
    }
  }

  /** Calls Discord with valid tokens, renewing them when they've run out or are turned down. */
  async #withTokens<T>(
    connection: DiscordConnection,
    call: (tokens: DiscordTokens) => Promise<T>,
  ): Promise<T> {
    if (!connection.tokens) throw signInEnded();
    const tokens =
      connection.tokens.expiresAt < Date.now() + RENEW_BEFORE_EXPIRY
        ? await this.#renewTokens(connection, connection.tokens)
        : connection.tokens;
    try {
      return await call(tokens);
    } catch (error) {
      if (!(error instanceof DiscordError) || error.status !== 401) throw error;
      return call(await this.#renewTokens(connection, tokens));
    }
  }

  async #renewTokens(connection: DiscordConnection, tokens: DiscordTokens): Promise<DiscordTokens> {
    try {
      connection.tokens = await this.#client.renewTokens(tokens);
    } catch (error) {
      if (!(error instanceof DiscordError) || error.status !== 400) throw error;
      connection.tokens = null;
      connection.posted = null;
      throw signInEnded();
    }
    // The old tokens no longer work, so losing the new ones would mean signing in again.
    await this.#save();
    return connection.tokens;
  }
}

const signInEnded = (): DiscordError =>
  new DiscordError('Discord ended the sign-in. Sign in again.');

const isStatusGone = (error: unknown): boolean =>
  error instanceof DiscordError && error.isRejection;

function ignoreDiscordError(error: unknown): void {
  if (!(error instanceof DiscordError)) throw error;
}
