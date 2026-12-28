/**
 * Decides what a person's status should show. Pure functions over plain data: no I/O and no clock,
 * so every rule can be tested by passing in a state and a time.
 */

import type { Game, ShownGame } from '../../shared/api';
import { HOUR, MINUTE } from '../../shared/time';
import type { SwitchReport } from '../integrations/nxapi';

/** Nothing reports when someone stops playing a game they picked by hand, so it ends by itself. */
const MANUAL_DURATION = 4 * HOUR;
/** Short outages of nxapi shouldn't make a status flicker. */
const KEEP_THROUGH_OUTAGE = 5 * MINUTE;

const HIDDEN_PROBLEM =
  'Your Switch isn’t sharing its status. On your profile, set Online-Status Display to all friends.';

export interface Off {
  mode: 'off';
}

export interface Manual {
  mode: 'manual';
  game: ShownGame;
  endsAt: number;
}

export interface Following {
  mode: 'auto';
  /** What the Switch reports. */
  reported: ShownGame | null;
  /** Shown in place of `reported` until the Switch changes game. */
  relabel: Game | null;
  checkedAt: number | null;
  lastSuccessAt: number;
  retryAt: number;
  problem: string;
}

export type Presence = Off | Manual | Following;

export const OFF: Off = { mode: 'off' };

export function pickGame(game: Game, now: number): Manual {
  return {
    mode: 'manual',
    game: { ...game, platform: 'Nintendo Switch 2', since: now },
    endsAt: now + MANUAL_DURATION,
  };
}

export function startFollowing(now: number): Following {
  return {
    mode: 'auto',
    reported: null,
    relabel: null,
    checkedAt: null,
    lastSuccessAt: now,
    retryAt: 0,
    problem: '',
  };
}

export function endExpiredPick(presence: Presence, isLinked: boolean, now: number): Presence {
  if (presence.mode !== 'manual' || now < presence.endsAt) return presence;
  return isLinked ? startFollowing(now) : OFF;
}

export function applyReport(presence: Following, report: SwitchReport, now: number): Following {
  const { reported } = presence;
  const isSameGame = report.game?.name === reported?.name;
  const knownStart = isSameGame ? reported?.since : null;
  return {
    ...presence,
    reported: report.game && {
      ...report.game,
      // Not every report has a start time. The first report of a game is the closest thing to one.
      since: knownStart ?? report.game.since ?? report.updatedAt,
    },
    relabel: isSameGame ? presence.relabel : null,
    checkedAt: now,
    lastSuccessAt: now,
    retryAt: 0,
    problem: report.isHidden ? HIDDEN_PROBLEM : '',
  };
}

export function applyFailure(
  presence: Following,
  failure: { message: string; retryAfter: number },
  now: number,
): Following {
  const isLongOutage = now - presence.lastSuccessAt > KEEP_THROUGH_OUTAGE;
  return {
    ...presence,
    ...(isLongOutage && { reported: null, relabel: null }),
    retryAt: now + failure.retryAfter,
    problem: failure.message,
  };
}

/** Shows another game's name and art while the Switch stays in what it's in now. */
export function relabelGame(presence: Following, game: Game | null): Following {
  if (!presence.reported) return presence;
  const relabel = game && { name: game.name, image: game.image ?? presence.reported.image };
  return { ...presence, relabel };
}

export function getShownGame(presence: Presence): ShownGame | null {
  switch (presence.mode) {
    case 'off':
      return null;
    case 'manual':
      return presence.game;
    case 'auto':
      return presence.reported && { ...presence.reported, ...presence.relabel };
  }
}
