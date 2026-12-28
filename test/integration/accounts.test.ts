import { runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';

import type { ApiErrorBody, MemberList } from '../../src/shared/api';
import { DAY, HOUR } from '../../src/shared/time';
import type { Watcher } from '../../src/worker/watcher/watcher';
import { createUser } from '../support/fake-discord';
import { ZELDA } from '../support/fake-nxapi';
import {
  amy,
  bob,
  getWatcherOf,
  internet,
  olive,
  passTime,
  runMinuteCheck,
  signIn,
  signInWithSwitch,
  TestBrowser,
  useFreshApp,
} from './harness';

const AMY_PRESENCE_ID = '0123456789abcdef';

useFreshApp();

const getMembers = async (owner: TestBrowser): Promise<MemberList> =>
  (await owner.api<MemberList>('GET', '/members')).body;

describe('owning the app', () => {
  it('goes to the first person to sign in', async () => {
    const owner = await signIn(olive);
    const member = await signIn(amy);
    expect(await owner.getState()).toMatchObject({ user: 'Olive', isOwner: true });
    expect(await member.getState()).toMatchObject({ user: 'Amy', isOwner: false });
  });

  it('goes to only one of two people who sign in at the same moment', async () => {
    const browsers = [new TestBrowser(), new TestBrowser()] as const;
    const results = await Promise.all([browsers[0].signIn(olive), browsers[1].signIn(amy)]);
    const states = await Promise.all(browsers.map((browser) => browser.api('GET', '/state')));
    expect(states.filter(({ body }) => body.isOwner)).toHaveLength(1);
    expect(results).toContain('/');
  });

  it('works from a second device', async () => {
    const first = await signIn(olive);
    const second = await signIn(olive);
    expect((await first.getState()).isOwner).toBe(true);
    expect((await second.getState()).isOwner).toBe(true);
  });

  it('stays with the owner after they erase everything', async () => {
    const owner = await signIn(olive);
    const member = await signIn(amy);
    expect((await owner.api('DELETE', '/account')).status).toBe(204);

    expect((await owner.api('GET', '/state')).status).toBe(401);
    expect((await member.api('GET', '/state')).status).toBe(401);
    expect(internet.discord.hasGrant(olive)).toBe(false);
    expect(internet.discord.hasGrant(amy)).toBe(false);

    expect(await new TestBrowser().signIn(bob)).toBe('/?problem=closed');
    const returned = await signIn(olive);
    expect((await returned.getState()).isOwner).toBe(true);
    expect(await getMembers(returned)).toMatchObject({ isOpen: false, members: [] });
  });
});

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

  it('is refused while closed, except for people who already joined', async () => {
    const owner = await signIn(olive);
    await signIn(amy);
    await owner.api('PATCH', '/members', { isOpen: false });

    expect(await new TestBrowser().signIn(bob)).toBe('/?problem=closed');
    expect(internet.discord.hasGrant(bob)).toBe(false);
    expect(await new TestBrowser().signIn(amy)).toBe('/');

    await owner.api('PATCH', '/members', { isOpen: true });
    expect(await new TestBrowser().signIn(bob)).toBe('/');
  });

  it('is refused when the app is full', async () => {
    const owner = await signIn(olive);
    const { capacity } = await getMembers(owner);
    for (let id = 0; id < capacity; id++) await signIn(createUser(100 + id, 'Guest'));
    expect(await new TestBrowser().signIn(bob)).toBe('/?problem=full');
    expect(internet.discord.hasGrant(bob)).toBe(false);
  });
});

describe('leaving', () => {
  it('deletes everything and gives back access to Discord', async () => {
    const owner = await signIn(olive);
    const { browser, console } = await signInWithSwitch(amy);
    console.game = ZELDA;
    await runMinuteCheck();
    const copiedSession = browser.session;

    expect((await browser.api('DELETE', '/account')).status).toBe(204);
    expect(internet.discord.getShownNames(amy)).toEqual([]);
    expect(internet.discord.hasGrant(amy)).toBe(false);
    expect((await getMembers(owner)).members).toEqual([]);

    browser.cookies.set('__Host-session', copiedSession);
    expect((await browser.api('GET', '/state')).status).toBe(401);
  });

  it('still works while Discord is down', async () => {
    await signIn(olive);
    const member = await signIn(amy);
    internet.discord.isDown = true;
    expect((await member.api('DELETE', '/account')).status).toBe(204);
    internet.discord.isDown = false;
    expect((await new TestBrowser().fetch('/api/state')).status).toBe(401);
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

  it('can be the owner’s decision', async () => {
    const owner = await signIn(olive);
    const member = await signIn(amy);
    const { members } = await getMembers(owner);
    const { body } = await owner.api<MemberList>('DELETE', `/members/${members[0]?.id ?? ''}`);
    expect(body.members).toEqual([]);
    expect((await member.api('GET', '/state')).status).toBe(401);
  });
});

describe('cleaning up', () => {
  it('deletes someone who never set anything up after a week', async () => {
    const owner = await signIn(olive);
    const member = await signIn(amy);
    await runMinuteCheck();
    passTime(7 * DAY - HOUR);
    await runMinuteCheck();
    expect((await getMembers(owner)).members).toHaveLength(1);

    passTime(HOUR);
    await runMinuteCheck();
    expect((await getMembers(owner)).members).toEqual([]);
    expect((await member.api('GET', '/state')).status).toBe(401);
  });

  it('starts the week over when they sign in again', async () => {
    const owner = await signIn(olive);
    const member = await signIn(amy);
    await runMinuteCheck();
    passTime(6 * DAY);
    await member.signIn(amy);
    await runMinuteCheck();
    passTime(6 * DAY);
    await runMinuteCheck();
    expect((await getMembers(owner)).members).toHaveLength(1);
  });

  it('keeps someone who only stopped following for a while', async () => {
    await signIn(olive);
    const { browser } = await signInWithSwitch(amy);
    await browser.api('POST', '/stop');
    await runMinuteCheck();
    passTime(30 * DAY);
    await runMinuteCheck();
    expect((await browser.getState()).link).not.toBeNull();
  });

  it('never removes the owner', async () => {
    const owner = await signIn(olive);
    await runMinuteCheck();
    passTime(30 * DAY);
    await runMinuteCheck();
    expect((await owner.getState()).isOwner).toBe(true);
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
    const { browser, console } = await signInWithSwitch(olive);
    console.game = ZELDA;
    await runMinuteCheck();
    const stored = await readStorage(getWatcherOf(browser));
    expect(Object.keys(stored ?? {}).sort()).toEqual(['data', 'iv']);
    const text = new TextDecoder('latin1').decode(stored?.data);
    expect(text).not.toMatch(/Olive|fake-|Zelda|nxapi|presence/);
  });

  it('names nobody in the list of members', async () => {
    const owner = await signIn(olive);
    await signIn(amy);
    const { members } = await getMembers(owner);
    expect(members).toEqual([
      { id: expect.stringMatching(/^[0-9a-f]{64}$/) as string, joinedAt: Date.now() },
    ]);
  });

  it('never reaches the browser as a token or a presence URL', async () => {
    const { browser } = await signInWithSwitch(olive);
    const { body } = await browser.api<unknown>('GET', '/state');
    expect(JSON.stringify(body)).not.toMatch(/fake-|abcdef0123456789/);
  });

  it('is nothing before anyone signs in, or after the owner leaves', async () => {
    await runMinuteCheck();
    const owner = await signIn(olive);
    const watcher = getWatcherOf(owner);
    await owner.api('DELETE', '/account');
    await runMinuteCheck();
    expect(await readStorage(watcher)).toBeUndefined();
  });

  it('is gone after leaving', async () => {
    await signIn(olive);
    const member = await signIn(amy);
    const watcher = getWatcherOf(member);
    expect(await readStorage(watcher)).toBeDefined();
    await member.api('DELETE', '/account');
    expect(await readStorage(watcher)).toBeUndefined();
  });
});

describe('managing members', () => {
  it('is only for the owner', async () => {
    await signIn(olive);
    const member = await signIn(amy);
    const answers = await Promise.all([
      member.api<ApiErrorBody>('GET', '/members'),
      member.api<ApiErrorBody>('PATCH', '/members', { isOpen: false }),
      member.api<ApiErrorBody>('DELETE', '/members/x'),
    ]);
    expect(answers.map(({ status }) => status)).toEqual([403, 403, 403]);
  });

  it('can’t reach anyone who isn’t a member, such as the owner', async () => {
    const owner = await signIn(olive);
    const [ownerWatcherId = ''] = owner.session.split('.');
    const { status } = await owner.api('DELETE', `/members/${ownerWatcherId}`);
    expect(status).toBe(404);
    expect((await owner.getState()).isOwner).toBe(true);
  });
});
