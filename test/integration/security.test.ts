/** Attacks that have to keep failing. docs/security.md explains what each group protects. */

import { listDurableObjectIds } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

import type { ApiErrorBody } from '../../src/shared/api';
import { randomHex } from '../../src/worker/security/bytes';
import { CLASSICS } from '../support/fake-nxapi';
import {
  amy,
  bob,
  internet,
  olive,
  ORIGIN,
  PRESENCE_URL,
  signIn,
  signInPlaying,
  TestBrowser,
  useFreshApp,
} from './harness';

useFreshApp();

const EVERY_CHANGE = [
  ['PUT', '/link'],
  ['DELETE', '/link'],
  ['POST', '/pause'],
  ['POST', '/resume'],
  ['PUT', '/label'],
  ['DELETE', '/label'],
  ['DELETE', '/session'],
  ['DELETE', '/account'],
] as const;

describe('sessions', () => {
  it('are needed for everything', async () => {
    await signIn(olive);
    const stranger = new TestBrowser();
    const requests = [...EVERY_CHANGE, ['GET', '/state'], ['GET', '/games?q=x']] as const;
    for (const [method, path] of requests) {
      const { status, body } = await stranger.api<ApiErrorBody>(method, path);
      expect([method, path, status, body.error.code]).toEqual([method, path, 401, 'signed_out']);
    }
  });

  it('can’t be made up from someone else’s', async () => {
    const victim = await signIn(olive);
    const member = await signIn(amy);
    const [victimId = ''] = victim.session.split('.');
    const [memberId = '', secret = '', signature = ''] = member.session.split('.');
    const forgeries = [
      `${victimId}.${secret}.${signature}`,
      `${memberId}.${secret}`,
      `${memberId}.${secret}.`,
      `${memberId}..${signature}`,
      `${memberId}.${secret}.${'0'.repeat(64)}`,
      `${memberId}.${secret}.${signature}0`,
      member.session.toUpperCase(),
      secret,
      `${olive.id}.${secret}.${signature}`,
      '',
    ];
    for (const forgery of forgeries) {
      const attacker = new TestBrowser();
      attacker.cookies.set('__Host-session', forgery);
      expect([forgery, (await attacker.api('GET', '/state')).status]).toEqual([forgery, 401]);
    }
  });

  it('never reach storage when they’re made up', async () => {
    await signIn(olive);
    const before = await listDurableObjectIds(env.WATCHER);
    const attacker = new TestBrowser();
    for (let i = 0; i < 20; i++) {
      attacker.cookies.set('__Host-session', `${randomHex(32)}.${randomHex(32)}.${randomHex(32)}`);
      await attacker.api('GET', '/state');
    }
    expect(await listDurableObjectIds(env.WATCHER)).toHaveLength(before.length);
  });

  it('are kept in locked-down cookies', async () => {
    const browser = new TestBrowser();
    const start = await browser.fetch('/auth/sign-in');
    const callback = internet.discord.authorize(start.headers.get('Location') ?? '', olive);
    const finish = await browser.fetch(callback);
    const cookies = [...start.headers.getSetCookie(), ...finish.headers.getSetCookie()];
    expect(cookies).toHaveLength(3);
    for (const cookie of cookies) {
      expect(cookie).toMatch(/^__Host-/);
      expect(cookie.split('; ')).toEqual(
        expect.arrayContaining(['Path=/', 'HttpOnly', 'Secure', 'SameSite=Lax']),
      );
    }
  });
});

describe('other websites', () => {
  const FOREIGN_ORIGINS = [
    'https://evil.example',
    `${ORIGIN}.evil.example`,
    ORIGIN.replace('https', 'http'),
    'null',
    undefined,
  ];

  it.each(FOREIGN_ORIGINS)('can’t make changes from %s', async (origin) => {
    const browser = await signIn(olive);
    for (const [method, path] of EVERY_CHANGE) {
      const response = await browser.fetch(`/api${path}`, {
        method,
        ...(origin && { headers: { Origin: origin } }),
      });
      expect([method, path, response.status]).toEqual([method, path, 403]);
    }
  });

  it('can’t make changes with a link', async () => {
    const browser = await signIn(olive);
    for (const path of ['/pause', '/resume', '/link', '/label', '/account', '/session']) {
      expect((await browser.fetch(`/api${path}`)).status).toBe(404);
    }
    expect((await browser.getState()).user).toBe('Olive');
  });

  it('can’t read answers', async () => {
    const browser = await signIn(olive);
    const headers = { Origin: 'https://evil.example' };
    const responses = [
      await browser.fetch('/api/state', { headers }),
      await browser.fetch('/api/nothing', { headers }),
      await browser.fetch('/api/pause', { method: 'POST', headers }),
      await new TestBrowser().fetch('/api/state', { headers }),
      await browser.fetch('/auth/sign-in', { headers }),
    ];
    expect(responses.map(({ status }) => status)).toEqual([200, 404, 403, 401, 302]);
    for (const response of responses) {
      expect(response.headers.has('Access-Control-Allow-Origin')).toBe(false);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    }
  });

  it('can’t sign someone in to another account', async () => {
    const attacker = new TestBrowser();
    const start = await attacker.fetch('/auth/sign-in');
    const callback = internet.discord.authorize(start.headers.get('Location') ?? '', olive);

    const victim = new TestBrowser();
    expect((await victim.fetch(callback)).headers.get('Location')).toBe('/?problem=cancelled');
    victim.cookies.set('__Host-state', 'something-else');
    expect((await victim.fetch(callback)).headers.get('Location')).toBe('/?problem=cancelled');
    const withoutState = await victim.fetch('/auth/callback?code=x&state=');
    expect(withoutState.headers.get('Location')).toBe('/?problem=cancelled');
    expect(internet.discord.calls).toEqual([]);
  });
});

describe('links', () => {
  const PREFIX = PRESENCE_URL.slice(0, -16);
  const ID = PRESENCE_URL.slice(-16);

  it.each([
    `https://evil.example/api/presence/${ID}`,
    `https://nxapi-presence.fancy.org.uk.evil.example/api/presence/${ID}`,
    `https://nxapi-presence.fancy.org.uk@evil.example/api/presence/${ID}`,
    `https://evil.example#${PRESENCE_URL}`,
    `${PREFIX}../../admin/${ID}`,
    `${PREFIX}${ID}extra`,
    `${PREFIX}%2e%2e/${ID}`,
    'http://169.254.169.254/latest/meta-data',
    'http://localhost/',
    'file:///etc/passwd',
  ])('can’t make the app call %s', async (url) => {
    const browser = await signIn(olive);
    expect((await browser.api('PUT', '/link', { url })).status).toBe(400);
    expect(internet.nxapi.calls).toEqual([]);
  });
});

describe('input', () => {
  it('can’t put just any picture on a profile', async () => {
    const browser = await signInPlaying(olive, CLASSICS);
    for (const image of [
      'https://evil.example/track.gif',
      'https://nintendo.com.evil.example/x.jpg',
      'http://assets.nintendo.com/x.jpg',
      `https://assets.nintendo.com/${'x'.repeat(500)}`,
      { toString: 'x' },
    ]) {
      await browser.api('PUT', '/label', { name: 'Zelda', image });
      expect(internet.discord.getActivities(olive)).toEqual([
        expect.objectContaining({
          name: 'Zelda',
          assets: { large_image: CLASSICS.imageUri, large_text: 'Zelda' },
        }),
      ]);
    }
  });

  it('is cut to what Discord accepts', async () => {
    const browser = await signInPlaying(olive, CLASSICS);
    await browser.api('PUT', '/label', { name: 'x'.repeat(4000), image: null });
    expect(internet.discord.getShownNames(olive)).toEqual(['x'.repeat(128)]);
  });

  it('is refused with a plain explanation when it makes no sense', async () => {
    const browser = await signIn(olive);
    const bodies = ['', 'null', '[]', '1', '{bad', '{}', '{"name":{}}', '{"url":["a"]}'];
    for (const path of ['/link', '/label']) {
      for (const body of bodies) {
        const response = await browser.fetch(`/api${path}`, {
          method: 'PUT',
          headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
          body,
        });
        const { error } = await response.json<ApiErrorBody>();
        expect([path, body, response.status]).toEqual([path, body, 400]);
        expect(error.message).not.toMatch(/undefined|null|JSON|object|expected|Cannot/);
      }
    }
  });

  it('has to be JSON, which other sites can’t send without permission', async () => {
    const browser = await signIn(olive);
    const response = await browser.fetch('/api/label', {
      method: 'PUT',
      headers: { Origin: ORIGIN, 'Content-Type': 'text/plain' },
      body: '{"name":"Zelda","image":null}',
    });
    expect(response.status).toBe(415);
  });

  it('is refused when it’s huge', async () => {
    const browser = await signIn(olive);
    const { status } = await browser.api('PUT', '/label', { name: 'x'.repeat(10_000) });
    expect(status).toBe(413);
  });
});

describe('floods', () => {
  /** Lets `allowed` requests through and remembers what they were counted under. */
  class CountingLimit implements RateLimit {
    readonly keys: string[] = [];
    constructor(readonly allowed: number) {}
    limit({ key }: RateLimitOptions): Promise<RateLimitOutcome> {
      this.keys.push(key);
      return Promise.resolve({ success: this.keys.length <= this.allowed });
    }
  }

  it('of sign-ins stop before Discord, counted by network', async () => {
    const limit = new CountingLimit(1);
    const attacker = new TestBrowser({ SIGN_IN_LIMIT: limit });
    attacker.cookies.set('__Host-state', 's');
    for (const address of ['2001:db8::1', '2001:db8::2', '2001:db8::3']) {
      attacker.cookies.set('__Host-state', 's');
      await attacker.fetch('/auth/callback?code=junk&state=s', {
        headers: { 'CF-Connecting-IP': address },
      });
    }
    expect(new Set(limit.keys)).toEqual(new Set(['2001:db8:0:0']));
    expect(internet.discord.calls).toHaveLength(1);
  });

  it('from one person stop before Discord, and leave others alone', async () => {
    await signInPlaying(bob, CLASSICS);
    const limit = new CountingLimit(3);
    const attacker = new TestBrowser({ API_LIMIT: limit });
    await attacker.signIn(bob);
    const callsBefore = internet.discord.calls.length;
    const statuses: number[] = [];
    for (let i = 0; i < 10; i++) {
      const game = { name: `Game ${String(i)}`, image: null };
      statuses.push((await attacker.api('PUT', '/label', game)).status);
    }
    expect(statuses).toEqual([200, 200, 200, 429, 429, 429, 429, 429, 429, 429]);
    expect(internet.discord.calls).toHaveLength(callsBefore + 3);
    expect(new Set(limit.keys)).toEqual(new Set([attacker.session.split('.')[0]]));
  });
});

describe('faults', () => {
  it('are logged, not shown', async () => {
    const browser = await signIn(olive);
    const broken = new TestBrowser({
      API_LIMIT: { limit: () => Promise.reject(new Error('secret detail')) },
    });
    broken.cookies.set('__Host-session', browser.session);
    const { status, body } = await broken.api<ApiErrorBody>('GET', '/state');
    expect(status).toBe(500);
    expect(body.error).toEqual({
      code: 'internal',
      message: 'Something went wrong. Try again.',
    });
  });
});
