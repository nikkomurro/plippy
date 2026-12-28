/** Discord's sign-in, and setting a status through its headless sessions. */

import * as z from 'zod';

import { SECOND } from '../../shared/time';
import { isTimeout, readJson } from './http';

const API_URL = 'https://discord.com/api/v10';
const AUTHORIZE_URL = 'https://discord.com/oauth2/authorize';
const STATUS_PATH = '/users/@me/headless-sessions';
/** `sdk.social_layer_presence` is what allows setting a status. */
const SCOPES = 'identify openid sdk.social_layer_presence';
const TIMEOUT = 15 * SECOND;

export interface DiscordTokens {
  access: string;
  refresh: string;
  expiresAt: number;
}

export interface DiscordUser {
  id: string;
  name: string;
}

/** What Discord shows on a profile. */
export interface Activity {
  /** 0 is "Playing". */
  type: 0;
  application_id: string;
  platform: 'desktop';
  name: string;
  details?: string | undefined;
  state: string;
  timestamps?: { start: number } | undefined;
  assets?: { large_image: string; large_text?: string | undefined } | undefined;
}

/** The message is written for the person using the app. */
export class DiscordError extends Error {
  override name = 'DiscordError';

  constructor(
    message: string,
    /** The HTTP status, or null when Discord gave no usable answer. */
    readonly status: number | null = null,
  ) {
    super(message);
  }

  /** True when Discord turned the request down, rather than being busy or unavailable. */
  get isRejection(): boolean {
    return this.status !== null && this.status >= 400 && this.status < 500 && this.status !== 429;
  }
}

const tokenResponse = z.object({
  access_token: z.string(),
  refresh_token: z.string(),
  expires_in: z.number(),
});
const userResponse = z.object({
  id: z.string(),
  username: z.string(),
  global_name: z.string().nullish(),
});
const statusResponse = z.object({ token: z.string() });

/** Every method throws a DiscordError when Discord doesn't do what was asked. */
export class DiscordClient {
  readonly #clientId: string;
  readonly #clientSecret: string;
  readonly #userAgent: string;

  constructor(env: Pick<Env, 'APP_URL' | 'DISCORD_CLIENT_ID' | 'DISCORD_CLIENT_SECRET'>) {
    this.#clientId = env.DISCORD_CLIENT_ID;
    this.#clientSecret = env.DISCORD_CLIENT_SECRET;
    this.#userAgent = `DiscordBot (${env.APP_URL}, 1.0)`;
  }

  /** The page where someone allows the app to use their account. */
  getAuthorizeUrl(redirectUri: string, state: string): string {
    const query = new URLSearchParams({
      client_id: this.#clientId,
      response_type: 'code',
      redirect_uri: redirectUri,
      scope: SCOPES,
      state,
    });
    return `${AUTHORIZE_URL}?${query.toString()}`;
  }

  redeemCode(code: string, redirectUri: string): Promise<DiscordTokens> {
    return this.#requestTokens({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
    });
  }

  /** Swaps tokens for new ones. The old ones stop working. */
  renewTokens({ refresh }: DiscordTokens): Promise<DiscordTokens> {
    return this.#requestTokens({ grant_type: 'refresh_token', refresh_token: refresh });
  }

  async revokeTokens({ refresh }: DiscordTokens): Promise<void> {
    await this.#requestOAuth('/oauth2/token/revoke', {
      token: refresh,
      token_type_hint: 'refresh_token',
    });
  }

  async getUser(tokens: DiscordTokens): Promise<DiscordUser> {
    const user = parseAnswer(userResponse, await this.#request('GET', '/users/@me', tokens));
    return { id: user.id, name: user.global_name ?? user.username };
  }

  /**
   * Shows an activity on the person's profile, or changes the one behind `statusToken`. Returns the
   * token for changing or ending it later.
   */
  async setStatus(
    tokens: DiscordTokens,
    activity: Activity,
    statusToken?: string,
  ): Promise<string> {
    const body = { activities: [activity], token: statusToken };
    const answer = await this.#request('POST', STATUS_PATH, tokens, body);
    return parseAnswer(statusResponse, answer).token;
  }

  async endStatus(tokens: DiscordTokens, statusToken: string): Promise<void> {
    await this.#request('POST', `${STATUS_PATH}/delete`, tokens, { token: statusToken });
  }

  async #requestTokens(params: Record<string, string>): Promise<DiscordTokens> {
    const answer = parseAnswer(tokenResponse, await this.#requestOAuth('/oauth2/token', params));
    return {
      access: answer.access_token,
      refresh: answer.refresh_token,
      expiresAt: Date.now() + answer.expires_in * SECOND,
    };
  }

  /** Calls Discord as the app. */
  #requestOAuth(path: string, params: Record<string, string>): Promise<unknown> {
    return this.#send(path, {
      method: 'POST',
      body: new URLSearchParams({
        client_id: this.#clientId,
        client_secret: this.#clientSecret,
        ...params,
      }),
    });
  }

  /** Calls Discord as the signed-in person. */
  #request(method: string, path: string, tokens: DiscordTokens, body?: object): Promise<unknown> {
    return this.#send(path, {
      method,
      headers: { Authorization: `Bearer ${tokens.access}`, 'Content-Type': 'application/json' },
      ...(body && { body: JSON.stringify(body) }),
    });
  }

  async #send(path: string, init: RequestInit): Promise<unknown> {
    const headers = new Headers(init.headers);
    headers.set('User-Agent', this.#userAgent);
    let response: Response;
    try {
      const signal = AbortSignal.timeout(TIMEOUT);
      response = await fetch(API_URL + path, { ...init, headers, signal });
    } catch (error) {
      const reason = isTimeout(error) ? 'took too long to answer' : 'can’t be reached right now';
      throw new DiscordError(`Discord ${reason}.`);
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new DiscordError(`Discord answered HTTP ${String(response.status)}.`, response.status);
    }
    return readJson(response);
  }
}

function parseAnswer<T>(schema: z.ZodType<T>, answer: unknown): T {
  const { success, data } = schema.safeParse(answer);
  if (!success) throw new DiscordError('Discord gave an unexpected answer.');
  return data;
}
