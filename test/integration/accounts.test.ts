import { runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

import { DAY, HOUR } from '../../src/shared/time';
import type { Watcher } from '../../src/worker/watcher/watcher';
import { createUser } from '../support/fake-discord';
import { ZELDA } from '../support/fake-nxapi';
import {
  amy,
  bob,
  getWatcherOf,
  internet,
  listPeople,
  olive,
  passTime,
  runMinuteCheck,
  signIn,
  signInPlaying,
  signInWithSwitch,
  TestBrowser,
  useFreshApp,
} from './harness';

const AMY_PRESENCE_ID = '0123456789abcdef';

useFreshApp();

describe('joining', () => {
  it('gives everyone their own status', async () => {
    const olives = await signInWithSwitch(olive);
    const amys = await signInWithSwitch(amy, AMY_PRESENCE_ID);
    olives.console.game = ZELDA;
    await runMinuteCheck();
    expect(internet.discord.getShownNames(olive)).toEqual([ZELDA.name]);
    expect(internet.discord.getShownNames(amy)).toEqual([]);

    olives.console.game = null;
    amys.console.game = ZELDA;
    await runMinuteCheck();
    expect(internet.discord.getShownNames(olive)).toEqual([]);
    expect(internet.discord.getShownNames(amy)).toEqual([ZELDA.name]);
  });

  it('leads to the same account from every device', async () => {
    await signInWithSwitch(olive);
    const second = await signIn(olive);
    expect((await second.getState()).link?.account).toBe('olive-switch');
    expect(await listPeople()).toHaveLength(1);
  });

  it('is refused once every place is taken, except for people who already joined', async () => {
    await signIn(amy);
    for (let id = 1; id < env.MAX_PEOPLE; id++) await signIn(createUser(100 + id, 'Guest'));
    expect(await new TestBrowser().signIn(bob)).toBe('/?problem=full');
    expect(internet.discord.hasGrant(bob)).toBe(false);

    const returned = await signIn(amy);
    await returned.api('DELETE', '/account');
    expect(await new TestBrowser().signIn(bob)).toBe('/');
  });
});

describe('leaving', () => {
  it('deletes everything and gives back access to Discord', async () => {
    const browser = await signInPlaying(amy, ZELDA);
    const copiedSession = browser.session;

    expect((await browser.api('DELETE', '/account')).status).toBe(204);
    expect(internet.discord.getShownNames(amy)).toEqual([]);
    expect(internet.discord.hasGrant(amy)).toBe(false);
    expect(await listPeople()).toEqual([]);

    browser.cookies.set('__Host-session', copiedSession);
    expect((await browser.api('GET', '/state')).status).toBe(401);
  });

  it('still works while Discord is down', async () => {
    const browser = await signIn(olive);
    internet.discord.isDown = true;
    expect((await browser.api('DELETE', '/account')).status).toBe(204);
    expect(await listPeople()).toEqual([]);
  });

  it('differs from signing out, which keeps the status going', async () => {
    const { browser, console } = await signInWithSwitch(olive);
    const copiedSession = browser.session;
    expect((await browser.api('DELETE', '/session')).status).toBe(204);
    browser.cookies.set('__Host-session', copiedSession);
    expect((await browser.api('GET', '/state')).status).toBe(401);

    console.game = ZELDA;
    await runMinuteCheck();
    expect(internet.discord.getShownNames(olive)).toEqual([ZELDA.name]);
  });

  it('leaves everyone else alone', async () => {
    const olives = await signIn(olive);
    const amys = await signIn(amy);
    await olives.api('DELETE', '/account');
    expect((await amys.getState()).user).toBe('Amy');
    expect(internet.discord.hasGrant(amy)).toBe(true);
  });
});

describe('cleaning up', () => {
  it('deletes someone who never linked a Switch after a week', async () => {
    const browser = await signIn(olive);
    await runMinuteCheck();
    passTime(7 * DAY - HOUR);
    await runMinuteCheck();
    expect(await listPeople()).toHaveLength(1);

    passTime(HOUR);
    await runMinuteCheck();
    expect(await listPeople()).toEqual([]);
    expect(internet.discord.hasGrant(olive)).toBe(false);
    expect((await browser.api('GET', '/state')).status).toBe(401);
  });

  it('starts the week over when they sign in again', async () => {
    const browser = await signIn(olive);
    await runMinuteCheck();
    passTime(6 * DAY);
    await browser.signIn(olive);
    await runMinuteCheck();
    passTime(6 * DAY);
    await runMinuteCheck();
    expect(await listPeople()).toHaveLength(1);
  });

  it('keeps someone who paused for a while', async () => {
    const { browser } = await signInWithSwitch(olive);
    await browser.api('POST', '/pause');
    await runMinuteCheck();
    passTime(30 * DAY);
    await runMinuteCheck();
    expect((await browser.getState()).link).not.toBeNull();
  });
});

describe('what’s stored', () => {
  interface Stored {
    iv: Uint8Array;
    data: ArrayBuffer;
  }

  const readStorage = (watcher: DurableObjectStub<Watcher>): Promise<Stored | undefined> =>
    runInDurableObject(watcher, (_watcher, { storage }) => storage.kv.get<Stored>('data'));

  it('is encrypted', async () => {
    const browser = await signInPlaying(olive, ZELDA);
    const stored = await readStorage(getWatcherOf(browser));
    expect(Object.keys(stored ?? {}).sort()).toEqual(['data', 'iv']);
    const text = new TextDecoder('latin1').decode(stored?.data);
    expect(text).not.toMatch(/Olive|fake-|Zelda|nxapi|presence/);
  });

  it('names nobody in the list of people', async () => {
    await signIn(olive);
    expect(await listPeople()).toEqual([expect.stringMatching(/^[0-9a-f]{64}$/)]);
  });

  it('never reaches the browser as a token or a presence URL', async () => {
    const { browser } = await signInWithSwitch(olive);
    const { body } = await browser.api<unknown>('GET', '/state');
    expect(JSON.stringify(body)).not.toMatch(/fake-|abcdef0123456789/);
  });

  it('is gone after leaving, also when a check was about to run', async () => {
    const browser = await signIn(olive);
    const watcher = getWatcherOf(browser);
    expect(await readStorage(watcher)).toBeDefined();
    await browser.api('DELETE', '/account');
    await watcher.check();
    expect(await readStorage(watcher)).toBeUndefined();
  });
});
