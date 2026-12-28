/** Runs the real Worker and its Durable Objects, with a stand-in for every service they call. */

import { reset } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, expect, vi } from 'vitest';

import type { AccountState } from '../../src/shared/api';
import { app } from '../../src/worker/http/app';
import { checkEveryone } from '../../src/worker/scheduled';
import type { Watcher } from '../../src/worker/watcher/watcher';
import { createUser, type FakeUser } from '../support/fake-discord';
import { FakeInternet } from '../support/fake-internet';
import type { FakeGame } from '../support/fake-nxapi';

export const ORIGIN = 'https://plippy.test';
export const PRESENCE_ID = 'abcdef0123456789';
export const PRESENCE_URL = `https://nxapi-presence.fancy.org.uk/api/presence/${PRESENCE_ID}`;
export const START = new Date('2026-06-01T12:00:00Z').getTime();

export const olive = createUser(1, 'Olive');
export const amy = createUser(2, 'Amy');
export const bob = createUser(3, 'Bob');

const noLimit: RateLimit = { limit: () => Promise.resolve({ success: true }) };

export let internet: FakeInternet;

/** Call this at the top of a test file, so every test starts with an empty app at a fixed time. */
export function useFreshApp(): void {
  beforeEach(() => {
    internet = new FakeInternet();
    vi.useFakeTimers({ toFake: ['Date'], now: START });
    vi.spyOn(globalThis, 'fetch').mockImplementation(internet.fetch);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(async () => {
    expect(internet.strays).toEqual([]);
    vi.useRealTimers();
    vi.restoreAllMocks();
    await reset();
  });
}

export function passTime(milliseconds: number): void {
  vi.setSystemTime(Date.now() + milliseconds);
}

/** What Cloudflare does every minute. */
export async function runMinuteCheck(): Promise<void> {
  await checkEveryone(env);
}

export interface Answer<T> {
  status: number;
  body: T;
  headers: Headers;
}

/** One browser, with its own cookies. */
export class TestBrowser {
  readonly cookies = new Map<string, string>();
  readonly #env: Env;

  constructor(overrides: Partial<Env> = {}) {
    this.#env = { ...env, SIGN_IN_LIMIT: noLimit, API_LIMIT: noLimit, ...overrides };
  }

  /** Doesn't follow redirects. */
  async fetch(path: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    const cookies = [...this.cookies].map(([name, value]) => `${name}=${value}`);
    if (cookies.length) headers.set('Cookie', cookies.join('; '));
    const response = await app.fetch(
      new Request(new URL(path, ORIGIN), { ...init, headers }),
      this.#env,
    );
    for (const cookie of response.headers.getSetCookie()) this.#store(cookie);
    return response;
  }

  /** Calls the API the way the app's own page does. */
  async api<T = AccountState>(method: string, path: string, body?: object): Promise<Answer<T>> {
    const response = await this.fetch(`/api${path}`, {
      method,
      headers: { Origin: ORIGIN, ...(body && { 'Content-Type': 'application/json' }) },
      ...(body && { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    return {
      status: response.status,
      body: (text ? JSON.parse(text) : null) as T,
      headers: response.headers,
    };
  }

  async getState(): Promise<AccountState> {
    const { status, body } = await this.api('GET', '/state');
    expect(status).toBe(200);
    return body;
  }

  /** Goes through Discord's page and back. Returns where that ends. */
  async signIn(user: FakeUser): Promise<string | null> {
    const start = await this.fetch('/auth/sign-in');
    const callback = internet.discord.authorize(start.headers.get('Location') ?? '', user);
    return (await this.fetch(callback)).headers.get('Location');
  }

  /** The cookie a signed-in browser proves itself with. */
  get session(): string {
    return this.cookies.get('__Host-session') ?? '';
  }

  #store(cookie: string): void {
    const [pair = '', ...attributes] = cookie.split('; ');
    const [name = '', value = ''] = pair.split('=');
    if (attributes.includes('Max-Age=0')) this.cookies.delete(name);
    else this.cookies.set(name, value);
  }
}

export async function signIn(user: FakeUser): Promise<TestBrowser> {
  const browser = new TestBrowser();
  expect(await browser.signIn(user)).toBe('/');
  return browser;
}

/** Signs in with a Switch linked. The returned console controls what it's playing. */
export async function signInWithSwitch(
  user: FakeUser,
  presenceId = PRESENCE_ID,
): Promise<{ browser: TestBrowser; console: ReturnType<typeof internet.nxapi.addConsole> }> {
  const console = internet.nxapi.addConsole(presenceId, `${user.username}-switch`);
  const browser = await signIn(user);
  expect((await browser.api('PUT', '/link', { url: presenceId })).status).toBe(200);
  return { browser, console };
}

/** Signs in with a Switch that's in `game`. */
export async function signInPlaying(user: FakeUser, game: FakeGame): Promise<TestBrowser> {
  const { browser, console } = await signInWithSwitch(user);
  console.game = game;
  await runMinuteCheck();
  return browser;
}

/** The IDs of the Watchers of everyone who uses the app. */
export const listPeople = async (): Promise<string[]> =>
  env.MEMBERS.get(env.MEMBERS.idFromName('members')).list();

export const getWatcherOf = (browser: TestBrowser): DurableObjectStub<Watcher> =>
  env.WATCHER.get(env.WATCHER.idFromString(browser.session.split('.')[0] ?? ''));
