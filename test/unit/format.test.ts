import { describe, expect, it } from 'vitest';

import {
  describeLink,
  describeOpenness,
  describeShowing,
  describeWhatsNext,
  formatElapsed,
} from '../../src/client/app/format';
import type { AccountState, LinkState } from '../../src/shared/api';
import { HOUR, MINUTE, SECOND } from '../../src/shared/time';

const link: LinkState = {
  account: 'Link',
  playing: null,
  isRelabelled: false,
  checkedAt: 0,
  problem: '',
};
const off: AccountState = {
  user: 'Amy',
  isOwner: false,
  discord: { isConnected: true, problem: '' },
  mode: 'off',
  showing: null,
  endsAt: null,
  recentGames: [],
  link: null,
};
const showing = { name: 'Zelda', image: null, platform: 'Nintendo Switch 2', since: 0 };

describe('formatElapsed', () => {
  it.each([
    [0, '0:00'],
    [-5 * SECOND, '0:00'],
    [4 * MINUTE + 5 * SECOND, '4:05'],
    [HOUR + 2 * MINUTE + 3 * SECOND, '1:02:03'],
    [100 * HOUR, '100:00:00'],
  ])('turns %d into %s', (milliseconds, text) => {
    expect(formatElapsed(milliseconds)).toBe(text);
  });
});

describe('describeShowing', () => {
  it('says where the game runs, or what to do next', () => {
    expect(describeShowing({ ...off, showing })).toBe('on Nintendo Switch 2');
    expect(describeShowing({ ...off, showing: { ...showing, details: 'Story' } })).toBe(
      'Story, on Nintendo Switch 2',
    );
    expect(describeShowing({ ...off, mode: 'auto', link })).toContain('Start a game');
    expect(describeShowing({ ...off, link })).toContain('Follow your Switch');
    expect(describeShowing(off)).toContain('Link your Switch');
  });
});

describe('describeWhatsNext', () => {
  it('says when a game picked by hand ends', () => {
    const picked: AccountState = { ...off, mode: 'manual', endsAt: 0 };
    expect(describeWhatsNext(off)).toBe('');
    expect(describeWhatsNext({ ...off, mode: 'auto' })).toContain('keeps updating');
    expect(describeWhatsNext(picked)).toContain('clears by itself');
    expect(describeWhatsNext({ ...picked, link })).toContain('goes back to following');
  });
});

describe('describeLink', () => {
  it('says what the Switch is doing and when that was checked', () => {
    const playing = { ...link, playing: 'Zelda' };
    expect(describeLink(link, false, 0)).toBe('Not following it right now.');
    expect(describeLink({ ...link, checkedAt: null }, true, 0)).toBe('Checking your Switch…');
    expect(describeLink(link, true, 0)).toBe('It isn’t in a game. Checked just now.');
    expect(describeLink(playing, true, 3 * MINUTE)).toBe('It’s playing Zelda. Checked 3 min ago.');
  });
});

describe('describeOpenness', () => {
  it('says whether anyone new can join', () => {
    const members = [{ id: 'x', joinedAt: 0 }];
    expect(describeOpenness({ isOpen: false, capacity: 1, members })).toContain('Nobody new');
    expect(describeOpenness({ isOpen: true, capacity: 1, members })).toContain('All places');
    expect(describeOpenness({ isOpen: true, capacity: 2, members })).toContain('all 2 places');
  });
});
