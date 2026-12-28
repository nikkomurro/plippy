import { afterEach, describe, expect, it, vi } from 'vitest';

import { DiscordClient, DiscordError } from '../../src/worker/integrations/discord';

const client = new DiscordClient({
  APP_URL: 'https://plippy.test',
  DISCORD_CLIENT_ID: '123',
  DISCORD_CLIENT_SECRET: 'secret',
});
const tokens = { access: 'access', refresh: 'refresh', expiresAt: 0 };

afterEach(() => vi.restoreAllMocks());

describe('the Discord client', () => {
  it('asks only for the permissions it needs', () => {
    const url = new URL(client.getAuthorizeUrl('https://plippy.test/auth/callback', 'state'));
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: '123',
      response_type: 'code',
      redirect_uri: 'https://plippy.test/auth/callback',
      scope: 'identify openid sdk.social_layer_presence',
      state: 'state',
    });
  });

  it('uses the display name, or the username without one', async () => {
    const answers = [
      { id: '1', username: 'amy', global_name: 'Amy' },
      { id: '1', username: 'amy', global_name: null },
    ];
    vi.spyOn(globalThis, 'fetch').mockImplementation(() =>
      Promise.resolve(Response.json(answers.shift())),
    );
    expect((await client.getUser(tokens)).name).toBe('Amy');
    expect((await client.getUser(tokens)).name).toBe('amy');
  });

  it.each([
    [
      'is slow',
      () => Promise.reject(new DOMException('', 'TimeoutError')),
      'Discord took too long to answer.',
    ],
    [
      'is gone',
      () => Promise.reject(new TypeError('Network')),
      'Discord can’t be reached right now.',
    ],
    [
      'answers oddly',
      () => Promise.resolve(Response.json({})),
      'Discord gave an unexpected answer.',
    ],
  ])('explains when Discord %s', async (_what, respond, message) => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(respond);
    await expect(client.getUser(tokens)).rejects.toThrow(message);
  });
});

describe('a Discord error', () => {
  it.each([
    [400, true],
    [404, true],
    [429, false],
    [503, false],
    [null, false],
  ])('with status %s is a rejection: %s', (status, isRejection) => {
    expect(new DiscordError('', status).isRejection).toBe(isRejection);
  });
});
