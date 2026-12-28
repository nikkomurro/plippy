import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HOUR } from '../../src/shared/time';
import {
  fetchSwitchReport,
  parsePresenceId,
  PRESENCE_URL,
} from '../../src/worker/integrations/nxapi';

const ID = '0123456789abcdef';
const NOW = new Date('2026-06-01T12:00:00Z').getTime();
const zelda = { name: 'Zelda', imageUri: '//assets.nintendo.com/zelda.jpg' };

const answer = (body: unknown, init?: ResponseInit): void => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    typeof body === 'string' ? new Response(body, init) : Response.json(body, init),
  );
};

const presence = (fields: object, title: object | null = null): object => ({
  friend: {
    name: 'Link',
    presence: { state: 'PLAYING', updatedAt: NOW / 1000, platform: 2, game: zelda, ...fields },
  },
  title,
});

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: NOW }));
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('parsePresenceId', () => {
  it.each([
    ID,
    ID.toUpperCase(),
    PRESENCE_URL + ID,
    `${PRESENCE_URL}${ID}/events`,
    `${PRESENCE_URL}${ID}?x=1`,
    `${PRESENCE_URL}${ID}#x`,
  ])('finds the ID in %s', (text) => {
    expect(parsePresenceId(text)).toBe(ID);
  });

  it.each(['', 'hello', ID.slice(1), `${ID}0`, `https://evil.example/${ID}`])(
    'finds none in %j',
    (text) => {
      expect(parsePresenceId(text)).toBeNull();
    },
  );
});

describe('fetchSwitchReport', () => {
  it('reads the game', async () => {
    answer(presence({}, { since: '2026-06-01T11:00:00Z' }));
    expect(await fetchSwitchReport(ID)).toEqual({
      account: 'Link',
      isHidden: false,
      updatedAt: NOW,
      game: {
        name: 'Zelda',
        image: 'https://assets.nintendo.com/zelda.jpg',
        details: undefined,
        platform: 'Nintendo Switch 2',
        since: NOW - HOUR,
      },
    });
  });

  it('copes with missing details', async () => {
    answer({ friend: { presence: { state: 'ONLINE', game: { name: 'Zelda' } } } });
    const report = await fetchSwitchReport(ID);
    expect(report).toMatchObject({ account: '', updatedAt: null });
    expect(report.game).toMatchObject({ image: null, platform: 'Nintendo Switch', since: null });
  });

  it.each([
    ['the console is idle', { state: 'INACTIVE' }],
    ['the HOME Menu is open', { game: {} }],
    ['the report is hours old', { updatedAt: (NOW - 3 * HOUR) / 1000 }],
  ])('has no game when %s', async (_reason, fields) => {
    answer(presence(fields));
    expect((await fetchSwitchReport(ID)).game).toBeNull();
  });

  it('notices a hidden status', async () => {
    answer(presence({ state: 'OFFLINE', updatedAt: 0 }));
    expect(await fetchSwitchReport(ID)).toMatchObject({ isHidden: true, game: null });
  });

  it.each([
    ['passes on nxapi’s own words', { error_message: 'Busy' }, 503, 'nxapi says: Busy'],
    ['copes with an error page', '<html>', 502, 'nxapi answered HTTP 502.'],
    ['explains an unknown presence', {}, 404, 'nxapi has no presence for that URL.'],
    ['refuses an odd answer', { hello: 1 }, 200, 'That address didn’t return'],
    ['refuses an answer that isn’t JSON', 'hello', 200, 'That address didn’t return'],
  ])('%s', async (_what, body, status, message) => {
    answer(body, { status });
    await expect(fetchSwitchReport(ID)).rejects.toThrow(message);
  });

  it('says how long to wait', async () => {
    answer({}, { status: 429, headers: { 'Retry-After': '90' } });
    await expect(fetchSwitchReport(ID)).rejects.toMatchObject({ retryAfter: 90_000 });
  });

  it('waits a while after a timeout', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new DOMException('', 'TimeoutError'));
    await expect(fetchSwitchReport(ID)).rejects.toMatchObject({
      message: 'nxapi took too long to answer.',
      retryAfter: 300_000,
    });
  });

  it('explains when nxapi can’t be reached', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Network'));
    await expect(fetchSwitchReport(ID)).rejects.toThrow('nxapi can’t be reached right now.');
  });
});
