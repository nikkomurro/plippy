import { describe, expect, it } from 'vitest';

import {
  describePlatform,
  describeSwitch,
  formatElapsed,
  summarize,
} from '../../src/client/app/format';
import type { AccountState, LinkState } from '../../src/shared/api';
import { HOUR, MINUTE, SECOND } from '../../src/shared/time';

const ZELDA = { name: 'Zelda', image: null };
const showing = { ...ZELDA, platform: 'Nintendo Switch 2', since: 0 };
const link: LinkState = {
  account: 'Link',
  isPaused: false,
  playing: null,
  isRelabelled: false,
  checkedAt: 0,
  problem: '',
};
const ready: AccountState = {
  user: 'Amy',
  discord: { isConnected: true, problem: '' },
  link,
  showing: null,
};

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

describe('summarize', () => {
  const problem = 'Down';
  const isPaused = true;

  it.each<[string, AccountState]>([
    ['Link your Switch', { ...ready, link: null }],
    ['Ready when you are', ready],
    ['Discord shows what you’re playing', { ...ready, showing }],
    ['Paused', { ...ready, link: { ...link, isPaused } }],
    ['Can’t see your Switch', { ...ready, link: { ...link, problem } }],
    ['Discord isn’t taking updates', { ...ready, discord: { isConnected: true, problem } }],
    ['Sign in to Discord again', { ...ready, discord: { isConnected: false, problem } }],
  ])('says “%s”', (title, state) => {
    expect(summarize(state).title).toBe(title);
  });

  it('still says a game shows through a short outage of nxapi', () => {
    const state = { ...ready, showing, link: { ...link, problem } };
    expect(summarize(state).title).toBe('Discord shows what you’re playing');
  });
});

describe('describeSwitch', () => {
  it('says what the Switch is doing and when that was checked', () => {
    const playing = { ...link, playing: ZELDA };
    expect(describeSwitch({ ...link, isPaused: true }, 0)).toBe('Not checking while paused.');
    expect(describeSwitch({ ...link, checkedAt: null }, 0)).toBe('Checking your Switch…');
    expect(describeSwitch(link, 0)).toBe('No game open. Checked just now.');
    expect(describeSwitch(playing, 3 * MINUTE)).toBe('Playing Zelda. Checked 3 min ago.');
  });

  it('doesn’t claim that no game is open when nobody can tell', () => {
    expect(describeSwitch({ ...link, problem: 'Down' }, 0)).toBe('');
  });
});

describe('describePlatform', () => {
  it('has the details a game reports, if any', () => {
    expect(describePlatform(showing)).toBe('on Nintendo Switch 2');
    expect(describePlatform({ ...showing, details: 'Story' })).toBe('Story, on Nintendo Switch 2');
  });
});
