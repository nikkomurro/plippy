/** The contract between the Worker's JSON API and the browser. */

export interface Game {
  name: string;
  /** Cover art, or null when there is none. */
  image: string | null;
}

export interface FoundGame extends Game {
  system: string;
}

export interface ShownGame extends Game {
  platform: string;
  /** Extra text some games report, such as the current mode. */
  details?: string | undefined;
  /** When play started, in milliseconds since the epoch. */
  since: number | null;
}

export interface AccountState {
  user: string;
  discord: { isConnected: boolean; problem: string };
  /** The linked Switch, or null before linking one. */
  link: LinkState | null;
  /** What Discord shows. */
  showing: ShownGame | null;
}

export interface LinkState {
  /** The Switch user's nickname. */
  account: string;
  isPaused: boolean;
  /** What the Switch reports, which differs from `showing` while it's relabelled. */
  playing: Game | null;
  isRelabelled: boolean;
  checkedAt: number | null;
  problem: string;
}

export interface ApiErrorBody {
  error: { code: string; message: string };
}

/** Why a sign-in failed, as passed to the front page in `?problem=`. */
export type SignInProblem = 'busy' | 'cancelled' | 'failed' | 'full';
