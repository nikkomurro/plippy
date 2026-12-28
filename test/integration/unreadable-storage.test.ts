/** In a file of its own, because an object that can't start can't be reset for another test. */

import { abortAllDurableObjects, runInDurableObject } from 'cloudflare:test';
import { expect, it } from 'vitest';

import { ZELDA } from '../support/fake-nxapi';
import {
  amy,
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

it('keeps everyone else’s status going when one person’s data can’t be read', async () => {
  const olives = await signIn(olive);
  const { console } = await signInWithSwitch(amy);
  await runInDurableObject(getWatcherOf(olives), (_watcher, { storage }) => {
    storage.kv.put('data', { iv: new Uint8Array(12), data: new ArrayBuffer(64) });
  });
  await abortAllDurableObjects();

  expect((await olives.api('GET', '/state')).status).toBe(500);
  expect(await new TestBrowser().signIn(olive)).toBe('/?problem=failed');

  console.game = ZELDA;
  await runMinuteCheck();
  expect(internet.discord.getShownNames(amy)).toEqual([ZELDA.name]);
});
