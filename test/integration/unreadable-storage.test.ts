/** In a file of its own, because an object that can't start can't be reset for another test. */

import { abortAllDurableObjects, runInDurableObject } from 'cloudflare:test';
import { expect, it } from 'vitest';

import { ZELDA } from '../support/fake-nxapi';
import {
  amy,
  bob,
  getWatcherOf,
  internet,
  olive,
  runMinuteCheck,
  signIn,
  signInWithSwitch,
  TestBrowser,
  useFreshApp,
} from './harness';

useFreshApp();

it('keeps the owner’s place and everyone else’s status when the owner’s data can’t be read', async () => {
  const owner = await signIn(olive);
  const { console } = await signInWithSwitch(amy);
  await runInDurableObject(getWatcherOf(owner), (_watcher, { storage }) => {
    storage.kv.put('data', { iv: new Uint8Array(12), data: new ArrayBuffer(64) });
  });
  await abortAllDurableObjects();

  expect((await owner.api('GET', '/state')).status).toBe(500);
  expect(await new TestBrowser().signIn(bob)).toBe('/?problem=failed');
  expect(internet.discord.hasGrant(bob)).toBe(false);

  console.game = ZELDA;
  await runMinuteCheck();
  expect(internet.discord.getShownNames(amy)).toEqual([ZELDA.name]);
});
