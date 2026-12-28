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

/** `off`: nothing is shown. `manual`: a game picked by hand. `auto`: whatever the Switch reports. */
export type Mode = 'off' | 'manual' | 'auto';

export interface AccountState {
  user: string;
  isOwner: boolean;
  discord: { isConnected: boolean; problem: string };
  mode: Mode;
  showing: ShownGame | null;
  /** When a game picked by hand stops showing. */
  endsAt: number | null;
  recentGames: Game[];
  /** The linked Switch, or null before linking one. */
  link: LinkState | null;
}

export interface LinkState {
  /** The Switch user's nickname. */
  account: string;
  /** What the Switch reports, which differs from `showing` while it's relabelled. */
  playing: string | null;
  isRelabelled: boolean;
  checkedAt: number | null;
  problem: string;
}

export interface MemberList {
  isOpen: boolean;
  capacity: number;
  members: Member[];
}

export interface Member {
  id: string;
  joinedAt: number;
}

export interface ApiErrorBody {
  error: { code: string; message: string };
}

/** Why a sign-in failed, as passed to the front page in `?problem=`. */
export type SignInProblem = 'busy' | 'cancelled' | 'closed' | 'failed' | 'full';
