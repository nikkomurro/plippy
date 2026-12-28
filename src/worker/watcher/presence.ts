/**
 * Decides what a person's status should show. Pure functions over plain data: no I/O and no clock,
 * so every rule can be tested by passing in a state and a time.
 */

import type { Game, ShownGame } from '../../shared/api';
import { MINUTE } from '../../shared/time';
import type { SwitchReport } from '../integrations/nxapi';

/** Short outages of nxapi shouldn't make a status flicker. */
const KEEP_THROUGH_OUTAGE = 5 * MINUTE;

const HIDDEN_PROBLEM =
  'Your Switch isn’t sharing its status. On your profile, set Online-Status Display to all friends.';

/** What's known about a Switch while it's being followed. */
export interface Presence {
  /** What the Switch reports. */
  reported: ShownGame | null;
  checkedAt: number | null;
  lastSuccessAt: number;
  retryAt: number;
  problem: string;
}

/**
 * Shows `game` whenever the Switch reports `title`. Collections like Nintendo Classics report their
 * own name, not the game that's open in them.
 */
export interface Relabel {
  title: string;
  game: Game;
}

export function startFollowing(now: number): Presence {
  return { reported: null, checkedAt: null, lastSuccessAt: now, retryAt: 0, problem: '' };
}

export function applyReport(presence: Presence, report: SwitchReport, now: number): Presence {
  const { reported } = presence;
  const knownStart = report.game?.name === reported?.name ? reported?.since : null;
  return {
    reported: report.game && {
      ...report.game,
      // Not every report has a start time. The first report of a game is the closest thing to one.
      since: knownStart ?? report.game.since ?? report.updatedAt,
    },
    checkedAt: now,
    lastSuccessAt: now,
    retryAt: 0,
    problem: report.isHidden ? HIDDEN_PROBLEM : '',
  };
}

export function applyFailure(
  presence: Presence,
  failure: { message: string; retryAfter: number },
  now: number,
): Presence {
  const isLongOutage = now - presence.lastSuccessAt > KEEP_THROUGH_OUTAGE;
  return {
    ...presence,
    reported: isLongOutage ? null : presence.reported,
    retryAt: now + failure.retryAfter,
    problem: failure.message,
  };
}

/** Uses the reported art if the chosen game has none. */
export const createRelabel = (reported: ShownGame, { name, image }: Game): Relabel => ({
  title: reported.name,
  game: { name, image: image ?? reported.image },
});

export const isRelabelled = (reported: ShownGame | null, relabel: Relabel | null): boolean =>
  reported !== null && reported.name === relabel?.title;

export function getShownGame(
  reported: ShownGame | null,
  relabel: Relabel | null,
): ShownGame | null {
  if (!reported) return null;
  return relabel && isRelabelled(reported, relabel) ? { ...reported, ...relabel.game } : reported;
}
