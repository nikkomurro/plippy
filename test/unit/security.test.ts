import { describe, expect, it } from 'vitest';

import { randomHex, toHex } from '../../src/worker/security/bytes';
import { decrypt, encrypt } from '../../src/worker/security/encryption';
import { toNetwork } from '../../src/worker/security/network';
import { signSession, verifySession } from '../../src/worker/security/session-token';

const KEY = new Uint8Array(32).fill(1).toBase64();
const OTHER_KEY = new Uint8Array(32).fill(2).toBase64();

describe('encryption', () => {
  it('gives back what went in', async () => {
    expect(await decrypt(KEY, 'amy', await encrypt(KEY, 'amy', 'héllo'))).toBe('héllo');
  });

  it('never encrypts the same text the same way', async () => {
    const [first, second] = await Promise.all([
      encrypt(KEY, 'amy', 'hello'),
      encrypt(KEY, 'amy', 'hello'),
    ]);
    expect(toHex(first.data)).not.toBe(toHex(second.data));
  });

  it('fails with another key or context, or when the data was changed', async () => {
    const encrypted = await encrypt(KEY, 'amy', 'hello');
    const changed = new Uint8Array(encrypted.data.slice(0));
    changed[0] = (changed[0] ?? 0) ^ 1;
    await expect(decrypt(OTHER_KEY, 'amy', encrypted)).rejects.toThrow();
    await expect(decrypt(KEY, 'bob', encrypted)).rejects.toThrow();
    await expect(decrypt(KEY, 'amy', { ...encrypted, data: changed.buffer })).rejects.toThrow();
  });
});

describe('session tokens', () => {
  const session = { watcherId: 'a'.repeat(64), secret: randomHex(32) };

  it('hold a session', async () => {
    expect(await verifySession(KEY, await signSession(KEY, session))).toEqual(session);
  });

  it('are refused when signed with another key', async () => {
    expect(await verifySession(OTHER_KEY, await signSession(KEY, session))).toBeNull();
  });

  it('are refused when changed', async () => {
    const token = await signSession(KEY, session);
    expect(await verifySession(KEY, token.replace('aaaa', 'aaab'))).toBeNull();
    expect(await verifySession(KEY, `${token}0`)).toBeNull();
    expect(await verifySession(KEY, '')).toBeNull();
  });
});

describe('toNetwork', () => {
  it.each([
    ['203.0.113.7', '203.0.113.7'],
    ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2'],
    ['2001:db8:1:2::1', '2001:db8:1:2'],
    ['2001:db8::1', '2001:db8:0:0'],
    ['2001:db8::a:b:c:d:e', '2001:db8:0:a'],
    ['::1', '0:0:0:0'],
    ['', ''],
  ])('counts %j under %j', (address, network) => {
    expect(toNetwork(address)).toBe(network);
  });
});
