import { describe, expect, it } from 'vitest';

import { HOUR, MINUTE } from '../../src/shared/time';
import type { SwitchReport } from '../../src/worker/integrations/nxapi';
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
} from '../../src/worker/watcher/presence';

const NOW = 1_000_000_000;
const ZELDA = { name: 'Zelda', image: 'https://assets.nintendo.com/zelda.jpg' };
const MARIO = { name: 'Mario', image: null };

const report = (game: { name: string; image: string | null } | null, since?: number) =>
  ({
    account: 'Link',
    isHidden: false,
    updatedAt: NOW - MINUTE,
    game: game && { ...game, platform: 'Nintendo Switch 2', since: since ?? null },
  }) satisfies SwitchReport;

const following = (): Following => applyReport(startFollowing(NOW), report(ZELDA), NOW);

describe('a game picked by hand', () => {
  it('shows from now on, for four hours', () => {
    const presence = pickGame(ZELDA, NOW);
    expect(getShownGame(presence)).toEqual({
      ...ZELDA,
      platform: 'Nintendo Switch 2',
      since: NOW,
    });
    expect(presence.endsAt).toBe(NOW + 4 * HOUR);
  });

  it('gives way to the Switch when it ends, or to nothing without one', () => {
    const presence = pickGame(ZELDA, NOW);
    expect(endExpiredPick(presence, true, presence.endsAt - 1)).toBe(presence);
    expect(endExpiredPick(presence, true, presence.endsAt)).toEqual(
      startFollowing(presence.endsAt),
    );
    expect(endExpiredPick(presence, false, presence.endsAt)).toBe(OFF);
  });
});

describe('a report from the Switch', () => {
  it('counts from the start time it has', () => {
    const presence = applyReport(startFollowing(NOW), report(ZELDA, NOW - HOUR), NOW);
    expect(getShownGame(presence)?.since).toBe(NOW - HOUR);
  });

  it('counts from the first report of the game when it has no start time', () => {
    const first = following();
    const second = applyReport(first, { ...report(ZELDA), updatedAt: NOW + HOUR }, NOW + HOUR);
    expect(getShownGame(first)?.since).toBe(NOW - MINUTE);
    expect(getShownGame(second)?.since).toBe(NOW - MINUTE);
  });

  it('clears an earlier problem', () => {
    const failed = applyFailure(following(), { message: 'Down', retryAfter: MINUTE }, NOW);
    expect(applyReport(failed, report(ZELDA), NOW)).toMatchObject({ problem: '', retryAt: 0 });
  });
});

describe('a failed report', () => {
  const failure = { message: 'Down', retryAfter: 2 * MINUTE };

  it('keeps the game through a short outage', () => {
    const presence = applyFailure(following(), failure, NOW + 5 * MINUTE);
    expect(getShownGame(presence)?.name).toBe('Zelda');
    expect(presence).toMatchObject({ problem: 'Down', retryAt: NOW + 7 * MINUTE });
  });

  it('clears the game in a long one', () => {
    const presence = applyFailure(following(), failure, NOW + 5 * MINUTE + 1);
    expect(getShownGame(presence)).toBeNull();
  });
});

describe('showing a different game', () => {
  it('replaces the name and the art, but not the start time', () => {
    const image = 'https://assets.nintendo.com/mario.jpg';
    const presence = relabelGame(following(), { ...MARIO, image });
    expect(getShownGame(presence)).toMatchObject({ name: 'Mario', image, since: NOW - MINUTE });
  });

  it('keeps the art of the real game when the other has none', () => {
    expect(getShownGame(relabelGame(following(), MARIO))?.image).toBe(ZELDA.image);
  });

  it('lasts as long as the Switch stays in the same game', () => {
    const relabelled = relabelGame(following(), MARIO);
    const same = applyReport(relabelled, report(ZELDA), NOW);
    const changed = applyReport(relabelled, report({ name: 'Kirby', image: null }), NOW);
    expect(getShownGame(same)?.name).toBe('Mario');
    expect(getShownGame(changed)?.name).toBe('Kirby');
  });

  it('does nothing while no game is reported', () => {
    const idle = startFollowing(NOW);
    expect(relabelGame(idle, MARIO)).toBe(idle);
  });
});
