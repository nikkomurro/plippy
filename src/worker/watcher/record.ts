import type { Game } from '../../shared/api';
import type { DiscordTokens, DiscordUser } from '../integrations/discord';
import type { BrowserSession } from './browser-sessions';
import { OFF, type Presence } from './presence';

const RECORD_VERSION = 2;

/** Everything Plippy keeps about one person. It's stored as a single encrypted value. */
export interface WatcherRecord {
  version: typeof RECORD_VERSION;
  user: DiscordUser | null;
  sessions: BrowserSession[];
  discord: DiscordConnection;
  link: SwitchLink | null;
  presence: Presence;
  recentGames: Game[];
  /** Since when nothing has been set up, or Discord access has been gone. */
  unusedSince: number | null;
}

export interface DiscordConnection {
  /** Null once Discord has ended the sign-in. */
  tokens: DiscordTokens | null;
  /** The status Discord is showing now. */
  posted: PostedStatus | null;
  problem: string;
}

export interface PostedStatus {
  /** Discord's handle for changing or ending this status. */
  token: string;
  /** The activity as sent, to tell whether it needs changing. */
  activity: string;
  postedAt: number;
}

export interface SwitchLink {
  presenceId: string;
  /** The Switch user's nickname. */
  account: string;
}

export function createRecord(): WatcherRecord {
  return {
    version: RECORD_VERSION,
    user: null,
    sessions: [],
    discord: { tokens: null, posted: null, problem: '' },
    link: null,
    presence: OFF,
    recentGames: [],
    unusedSince: null,
  };
}

export function parseRecord(json: string): WatcherRecord {
  // Safe to trust the shape: decryption has already proven that this app wrote it.
  const record = JSON.parse(json) as WatcherRecord;
  // The type only allows the current version, but storage may have been written by another one.
  const version: number = record.version;
  if (version !== RECORD_VERSION) throw new Error(`Unknown record version: ${String(version)}`);
  return record;
}
