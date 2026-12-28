import { DurableObject } from 'cloudflare:workers';

import type { AccountState, Game } from '../../shared/api';
import { DAY } from '../../shared/time';
import {
  DiscordClient,
  DiscordError,
  type DiscordTokens,
  type DiscordUser,
} from '../integrations/discord';
import { fetchSwitchReport, NxapiError, type SwitchReport } from '../integrations/nxapi';
import { addSession, hasSession, removeSession } from './browser-sessions';
import { EncryptedStore } from './encrypted-store';
import {
  applyFailure,
  applyReport,
  endExpiredPick,
  getShownGame,
  OFF,
  pickGame,
  relabelGame,
  startFollowing,
  type Following,
} from './presence';
import { addRecentGame } from './recent-games';
import { createRecord, parseRecord, type WatcherRecord } from './record';
import { SerialQueue } from './serial-queue';
import { StatusPublisher } from './status-publisher';

const KEEP_UNUSED = 7 * DAY;

/** What a Watcher knows about its person. Whether they own the app isn't part of that. */
export type WatcherState = Omit<AccountState, 'isOwner'>;

/** Expected failures are returned, because errors lose their class on the way out of an object. */
export type LinkResult = { ok: true; state: WatcherState } | { ok: false; message: string };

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
    // make the owner's Watcher look unclaimed, and the next person to sign in would own the app.
    void ctx.blockConcurrencyWhile(async () => {
      const json = await this.#store.load();
      if (json !== null) this.#record = parseRecord(json);
    });
  }

  getState(): WatcherState {
    const { user, discord, link, presence, recentGames } = this.#record;
    const following = presence.mode === 'auto' ? presence : null;
    return {
      user: user?.name ?? '',
      discord: { isConnected: discord.tokens !== null, problem: discord.problem },
      mode: presence.mode,
      showing: getShownGame(presence),
      endsAt: presence.mode === 'manual' ? presence.endsAt : null,
      recentGames,
      link: link && {
        account: link.account,
        playing: following?.reported?.name ?? null,
        isRelabelled: Boolean(following?.relabel),
        checkedAt: following?.checkedAt ?? null,
        problem: following?.problem ?? '',
      },
    };
  }

  getUserId(): string | null {
    return this.#record.user?.id ?? null;
  }

  /** Runs every minute. Returns false once this has gone unused for so long that it should go. */
  async check(): Promise<boolean> {
    // Before the first sign-in there's nothing to check, and nothing worth storing.
    if (!this.#record.user) return true;
    await this.#change(async (record) => {
      const isUnused = !record.discord.tokens || (!record.link && record.presence.mode === 'off');
      record.unusedSince = isUnused ? (record.unusedSince ?? Date.now()) : null;
      if (!record.discord.tokens) return;

      record.presence = endExpiredPick(record.presence, record.link !== null, Date.now());
      if (record.presence.mode === 'auto') await this.#lookAtSwitch(record, record.presence);
    });
    const { unusedSince } = this.#record;
    return unusedSince === null || Date.now() - unusedSince < KEEP_UNUSED;
  }

  pickGame(game: Game): Promise<WatcherState> {
    return this.#change((record) => {
      record.presence = pickGame(game, Date.now());
      record.recentGames = addRecentGame(record.recentGames, game);
    });
  }

  stop(): Promise<WatcherState> {
    return this.#change((record) => {
      record.presence = OFF;
    });
  }

  follow(): Promise<WatcherState> {
    return this.#change(async (record) => {
      if (record.link) await this.#lookAtSwitch(record, startFollowing(Date.now()));
    });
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
      record.link = { presenceId, account: report.account };
      record.presence = applyReport(startFollowing(now), report, now);
    });
    return { ok: true, state };
  }

  unlink(): Promise<WatcherState> {
    return this.#change((record) => {
      record.link = null;
      if (record.presence.mode === 'auto') record.presence = OFF;
    });
  }

  /** Shows another game's name while the Switch stays in this one. Null undoes that. */
  relabel(game: Game | null): Promise<WatcherState> {
    return this.#change((record) => {
      if (record.presence.mode !== 'auto') return;
      record.presence = relabelGame(record.presence, game);
      if (game) record.recentGames = addRecentGame(record.recentGames, game);
    });
  }

  isSignedIn(secret: string): Promise<boolean> {
    return hasSession(this.#record.sessions, secret, Date.now());
  }

  /** Returns the secret that keeps this browser signed in, or null if this is someone else's. */
  async signIn(
    user: DiscordUser,
    tokens: DiscordTokens,
    expiresAt: number,
  ): Promise<string | null> {
    let secret: string | null = null;
    await this.#change(async (record) => {
      if (record.user && record.user.id !== user.id) return;
      const added = await addSession(record.sessions, expiresAt, Date.now());
      secret = added.secret;
      record.user = user;
      record.sessions = added.sessions;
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
  #change(apply: (record: WatcherRecord) => void | Promise<void>): Promise<WatcherState> {
    return this.#queue.run(async () => {
      try {
        await apply(this.#record);
        await this.#publisher.publish(this.#record.discord, getShownGame(this.#record.presence));
      } finally {
        await this.#save();
      }
      return this.getState();
    });
  }

  async #lookAtSwitch(record: WatcherRecord, presence: Following): Promise<void> {
    record.presence = presence;
    if (!record.link || Date.now() < presence.retryAt) return;
    try {
      const report = await fetchSwitchReport(record.link.presenceId);
      record.presence = applyReport(presence, report, Date.now());
    } catch (error) {
      if (!(error instanceof NxapiError)) throw error;
      record.presence = applyFailure(presence, error, Date.now());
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
