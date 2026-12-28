import { describe, expect, it } from 'vitest';

import { HOUR, MINUTE } from '../../src/shared/time';
import type { SwitchReport } from '../../src/worker/integrations/nxapi';
import {
  applyFailure,
  applyReport,
  createRelabel,
  getShownGame,
  isRelabelled,
  startFollowing,
  type Presence,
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

const following = (): Presence => applyReport(startFollowing(NOW), report(ZELDA), NOW);

describe('a report from the Switch', () => {
  it('counts from the start time it has', () => {
    const { reported } = applyReport(startFollowing(NOW), report(ZELDA, NOW - HOUR), NOW);
    expect(reported?.since).toBe(NOW - HOUR);
  });

  it('counts from the first report of the game when it has no start time', () => {
    const first = following();
    const second = applyReport(first, { ...report(ZELDA), updatedAt: NOW + HOUR }, NOW + HOUR);
    expect(first.reported?.since).toBe(NOW - MINUTE);
    expect(second.reported?.since).toBe(NOW - MINUTE);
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
    expect(presence.reported?.name).toBe('Zelda');
    expect(presence).toMatchObject({ problem: 'Down', retryAt: NOW + 7 * MINUTE });
  });

  it('clears the game in a long one', () => {
    const presence = applyFailure(following(), failure, NOW + 5 * MINUTE + 1);
    expect(presence.reported).toBeNull();
  });
});

describe('showing a different game', () => {
  const image = 'https://assets.nintendo.com/mario.jpg';
  const zelda = { ...ZELDA, platform: 'Nintendo Switch 2', since: NOW };
  const kirby = { ...zelda, name: 'Kirby' };

  it('replaces the name and the art, but not the start time', () => {
    const relabel = createRelabel(zelda, { ...MARIO, image });
    expect(getShownGame(zelda, relabel)).toEqual({ ...zelda, name: 'Mario', image });
  });

  it('keeps the art of the real game when the other has none', () => {
    expect(getShownGame(zelda, createRelabel(zelda, MARIO))?.image).toBe(ZELDA.image);
  });

  it('is only for the game it was chosen for', () => {
    const relabel = createRelabel(zelda, MARIO);
    expect(isRelabelled(zelda, relabel)).toBe(true);
    expect(isRelabelled(kirby, relabel)).toBe(false);
    expect(getShownGame(kirby, relabel)).toBe(kirby);
  });

  it('is nothing without a game or a choice', () => {
    expect(getShownGame(null, createRelabel(zelda, MARIO))).toBeNull();
    expect(isRelabelled(null, null)).toBe(false);
    expect(getShownGame(zelda, null)).toBe(zelda);
  });
});
