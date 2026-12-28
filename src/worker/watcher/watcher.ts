import { DurableObject } from 'cloudflare:workers';

import type { AccountState, Game, LinkState, ShownGame } from '../../shared/api';
import { DAY } from '../../shared/time';
import {
  DiscordClient,
  DiscordError,
  type DiscordTokens,
  type DiscordUser,
} from '../integrations/discord';
import { fetchSwitchReport, NxapiError, type SwitchReport } from '../integrations/nxapi';
import { addSession, createSession, hasSession, removeSession } from './browser-sessions';
import { EncryptedStore } from './encrypted-store';
import {
  applyFailure,
  applyReport,
  createRelabel,
  getShownGame,
  isRelabelled,
  startFollowing,
  type Presence,
} from './presence';
import { createRecord, parseRecord, type SwitchLink, type WatcherRecord } from './record';
import { SerialQueue } from './serial-queue';
import { StatusPublisher } from './status-publisher';

const KEEP_UNUSED = 7 * DAY;

/** Expected failures are returned, because errors lose their class on the way out of an object. */
export type LinkResult = { ok: true; state: AccountState } | { ok: false; message: string };

/**
 * Holds everything about one person and keeps their Discord status right. Each person has their own
 * object, so their data and their failures stay apart.
 *
 * Every member that isn't #private can be called from the Worker.
 */
export class Watcher extends DurableObject<Env> {
  readonly #store: EncryptedStore;
  readonly #discord: DiscordClient;
  readonly #publisher: StatusPublisher;
  readonly #queue = new SerialQueue();
  #record = createRecord();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.#store = new EncryptedStore(ctx.storage, env.DATA_KEY, ctx.id.toString());
    this.#discord = new DiscordClient(env);
    this.#publisher = new StatusPublisher(this.#discord, env.DISCORD_CLIENT_ID, () => this.#save());
    // If the record can't be read, this fails and so does every call. Starting empty instead would
    // overwrite data that may only need the right key.
    void ctx.blockConcurrencyWhile(async () => {
      const json = await this.#store.load();
      if (json !== null) this.#record = parseRecord(json);
    });
  }

  getState(): AccountState {
    const { user, discord, link } = this.#record;
    return {
      user: user?.name ?? '',
      discord: { isConnected: discord.tokens !== null, problem: discord.problem },
      link: link && toLinkState(link),
      showing: getGameToShow(this.#record),
    };
  }

  /** Runs every minute. Returns false once this has gone unused for so long that it should go. */
  async check(): Promise<boolean> {
    // They're only just signing in or leaving. Saving now would leave something behind.
    if (!this.#record.user) return true;
    await this.#change(async (record) => {
      const { link } = record;
      const isUnused = !record.discord.tokens || !link;
      record.unusedSince = isUnused ? (record.unusedSince ?? Date.now()) : null;
      if (record.discord.tokens && link?.presence) await this.#lookAtSwitch(link, link.presence);
    });
    const { unusedSince } = this.#record;
    return unusedSince === null || Date.now() - unusedSince < KEEP_UNUSED;
  }

  async link(presenceId: string): Promise<LinkResult> {
    let report: SwitchReport;
    try {
      report = await fetchSwitchReport(presenceId);
    } catch (error) {
      if (error instanceof NxapiError) return { ok: false, message: error.message };
      throw error;
    }
    const state = await this.#change((record) => {
      const now = Date.now();
      record.link = {
        presenceId,
        account: report.account,
        relabel: null,
        presence: applyReport(startFollowing(now), report, now),
      };
    });
    return { ok: true, state };
  }

  unlink(): Promise<AccountState> {
    return this.#change((record) => {
      record.link = null;
    });
  }

  pause(): Promise<AccountState> {
    return this.#change(({ link }) => {
      if (link) link.presence = null;
    });
  }

  resume(): Promise<AccountState> {
    return this.#change(async ({ link }) => {
      if (link) await this.#lookAtSwitch(link, startFollowing(Date.now()));
    });
  }

  /** Shows another game whenever the Switch reports the current one. Null undoes that. */
  relabel(game: Game | null): Promise<AccountState> {
    return this.#change(({ link }) => {
      if (!link) return;
      const reported = link.presence?.reported;
      if (!game) link.relabel = null;
      else if (reported) link.relabel = createRelabel(reported, game);
    });
  }

  isSignedIn(secret: string): Promise<boolean> {
    return hasSession(this.#record.sessions, secret, Date.now());
  }

  /** Returns the secret that keeps this browser signed in. */
  async signIn(user: DiscordUser, tokens: DiscordTokens, expiresAt: number): Promise<string> {
    const { secret, session } = await createSession(expiresAt);
    await this.#change((record) => {
      record.user = user;
      record.sessions = addSession(record.sessions, session, Date.now());
      record.discord.tokens = tokens;
      record.unusedSince = null;
    });
    return secret;
  }

  async signOut(secret: string): Promise<void> {
    await this.#change(async (record) => {
      record.sessions = await removeSession(record.sessions, secret);
    });
  }

  /** Clears the status, gives back access to Discord and deletes everything stored here. */
  erase(): Promise<void> {
    return this.#queue.run(async () => {
      const { discord } = this.#record;
      await this.#publisher.publish(discord, null);
      if (discord.tokens) await this.#revoke(discord.tokens);
      this.#record = createRecord();
      await this.#store.clear();
    });
  }

  /** Makes a change, then brings Discord in line with it and saves. */
  #change(apply: (record: WatcherRecord) => void | Promise<void>): Promise<AccountState> {
    return this.#queue.run(async () => {
      try {
        await apply(this.#record);
        await this.#publisher.publish(this.#record.discord, getGameToShow(this.#record));
      } finally {
        await this.#save();
      }
      return this.getState();
    });
  }

  async #lookAtSwitch(link: SwitchLink, presence: Presence): Promise<void> {
    link.presence = presence;
    if (Date.now() < presence.retryAt) return;
    try {
      const report = await fetchSwitchReport(link.presenceId);
      link.presence = applyReport(presence, report, Date.now());
    } catch (error) {
      if (!(error instanceof NxapiError)) throw error;
      link.presence = applyFailure(presence, error, Date.now());
    }
  }

  async #revoke(tokens: DiscordTokens): Promise<void> {
    try {
      await this.#discord.revokeTokens(tokens);
    } catch (error) {
      // They can still remove the app in Discord, so this shouldn't keep their data from going.
      if (!(error instanceof DiscordError)) throw error;
      console.error('Revoking tokens failed:', error.message);
    }
  }

  #save(): Promise<void> {
    return this.#store.save(JSON.stringify(this.#record));
  }
}

const getGameToShow = ({ link }: WatcherRecord): ShownGame | null =>
  link && getShownGame(link.presence?.reported ?? null, link.relabel);

function toLinkState({ account, relabel, presence }: SwitchLink): LinkState {
  const reported = presence?.reported ?? null;
  return {
    account,
    isPaused: presence === null,
    playing: reported && { name: reported.name, image: reported.image },
    isRelabelled: isRelabelled(reported, relabel),
    checkedAt: presence?.checkedAt ?? null,
    problem: presence?.problem ?? '',
  };
}
