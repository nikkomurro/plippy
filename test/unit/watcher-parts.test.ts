import { describe, expect, it } from 'vitest';

import {
  addSession,
  hasSession,
  removeSession,
  type BrowserSession,
} from '../../src/worker/watcher/browser-sessions';
import { addRecentGame } from '../../src/worker/watcher/recent-games';
import { createRecord, parseRecord } from '../../src/worker/watcher/record';
import { SerialQueue } from '../../src/worker/watcher/serial-queue';

describe('browser sessions', () => {
  it('last until they expire', async () => {
    const { secret, sessions } = await addSession([], 100, 0);
    expect(await hasSession(sessions, secret, 99)).toBe(true);
    expect(await hasSession(sessions, secret, 100)).toBe(false);
    expect(await hasSession(sessions, 'other', 0)).toBe(false);
  });

  it('keep only a hash of the secret', async () => {
    const { secret, sessions } = await addSession([], 100, 0);
    expect(JSON.stringify(sessions)).not.toContain(secret);
  });

  it('end one at a time', async () => {
    const first = await addSession([], 100, 0);
    const second = await addSession(first.sessions, 100, 0);
    const left = await removeSession(second.sessions, first.secret);
    expect(await hasSession(left, first.secret, 0)).toBe(false);
    expect(await hasSession(left, second.secret, 0)).toBe(true);
  });

  it('drop the expired ones, and the oldest past ten', async () => {
    let sessions: BrowserSession[] = [{ secretHash: 'expired', expiresAt: 5 }];
    for (let i = 0; i < 12; i++) ({ sessions } = await addSession(sessions, 100 + i, 10));
    expect(sessions.map(({ expiresAt }) => expiresAt)).toEqual([
      111, 110, 109, 108, 107, 106, 105, 104, 103, 102,
    ]);
  });
});

describe('recent games', () => {
  const named = (name: string): { name: string; image: null } => ({ name, image: null });

  it('have the latest first, without repeats', () => {
    const games = ['a', 'b', 'a'].map(named).reduce(addRecentGame, []);
    expect(games).toEqual([named('a'), named('b')]);
  });

  it('stop at nine', () => {
    const games = Array.from({ length: 12 }, (_, i) => named(String(i))).reduce(addRecentGame, []);
    expect(games.map(({ name }) => Number(name))).toEqual([11, 10, 9, 8, 7, 6, 5, 4, 3]);
  });
});

describe('stored records', () => {
  it('survive being saved', () => {
    expect(parseRecord(JSON.stringify(createRecord()))).toEqual(createRecord());
  });

  it('are refused when another version of the app wrote them', () => {
    expect(() => parseRecord('{"version":99}')).toThrow('Unknown record version: 99');
    expect(() => parseRecord('{}')).toThrow('Unknown record version');
  });
});

describe('the serial queue', () => {
  it('finishes one task before it starts the next', async () => {
    const queue = new SerialQueue();
    const events: string[] = [];
    const task = (name: string) => async (): Promise<string> => {
      events.push(`${name} starts`);
      await Promise.resolve();
      events.push(`${name} ends`);
      return name;
    };
    expect(await Promise.all([queue.run(task('a')), queue.run(task('b'))])).toEqual(['a', 'b']);
    expect(events).toEqual(['a starts', 'a ends', 'b starts', 'b ends']);
  });

  it('carries on after a task that fails', async () => {
    const queue = new SerialQueue();
    const failed = queue.run(() => Promise.reject(new Error('No')));
    const next = queue.run(() => Promise.resolve('fine'));
    await expect(failed).rejects.toThrow('No');
    expect(await next).toBe('fine');
  });
});
