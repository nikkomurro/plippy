/** Reads what a Switch is playing from nxapi, a community service that watches consoles as a friend. */

import * as z from 'zod';

import type { ShownGame } from '../../shared/api';
import { MINUTE, SECOND } from '../../shared/time';
import { isTimeout, readJson, toHttpsUrl, USER_AGENT } from './http';

export const PRESENCE_URL = 'https://nxapi-presence.fancy.org.uk/api/presence/';

const TIMEOUT = 30 * SECOND;
const RETRY_AFTER_TIMEOUT = 5 * MINUTE;
/** A console that's online updates its presence about once an hour. */
const STALE_AFTER = 150 * MINUTE;

const PLAYING_STATES = ['ONLINE', 'PLAYING'];
const PLATFORMS = new Map([
  [1, 'Nintendo Switch'],
  [2, 'Nintendo Switch 2'],
]);

export interface SwitchReport {
  /** The Switch user's nickname. */
  account: string;
  /** Whether the Switch keeps its status from the friend that's watching. */
  isHidden: boolean;
  updatedAt: number | null;
  /** Null when the Switch is off or on the HOME Menu. */
  game: ShownGame | null;
}

/** The message is written for the person using the app. */
export class NxapiError extends Error {
  override name = 'NxapiError';

  constructor(
    message: string,
    /** How long to wait before asking again, in milliseconds. */
    readonly retryAfter = 0,
  ) {
    super(message);
  }
}

const presenceResponse = z.object({
  friend: z.object({
    name: z.string().nullish(),
    presence: z.object({
      state: z.string(),
      updatedAt: z.number().nullish(),
      platform: z.number().nullish(),
      game: z
        .object({
          name: z.string().nullish(),
          imageUri: z.string().nullish(),
          sysDescription: z.string().nullish(),
        })
        .nullish(),
    }),
  }),
  title: z.object({ since: z.string().nullish(), image_url: z.string().nullish() }).nullish(),
});

const errorResponse = z.object({ error_message: z.string().min(1) });

/**
 * Finds the ID in a presence URL, or accepts the ID by itself. Only the ID is ever used, so nobody
 * can make the app send requests to another address.
 */
export function parsePresenceId(text: string): string | null {
  const id = text.startsWith(PRESENCE_URL) ? text.slice(PRESENCE_URL.length) : text;
  return /^([0-9a-f]{16})(?=$|[/?#])/i.exec(id)?.[1]?.toLowerCase() ?? null;
}

/** Throws an NxapiError when there's no usable answer. */
export async function fetchSwitchReport(presenceId: string): Promise<SwitchReport> {
  const response = await requestPresence(presenceId);
  const body = await readJson(response);
  if (!response.ok) throw toNxapiError(response, body);

  const { success, data } = presenceResponse.safeParse(body);
  if (!success) throw new NxapiError('That address didn’t return what a Switch is playing.');
  return toSwitchReport(data);
}

function toSwitchReport({ friend, title }: z.infer<typeof presenceResponse>): SwitchReport {
  const { state, updatedAt: updatedAtSeconds, platform, game } = friend.presence;
  const updatedAt = updatedAtSeconds ? updatedAtSeconds * SECOND : null;
  const isStale = updatedAt !== null && Date.now() - updatedAt > STALE_AFTER;
  const report = {
    account: friend.name ?? '',
    isHidden: updatedAtSeconds === 0,
    updatedAt,
  };
  if (!PLAYING_STATES.includes(state) || isStale || !game?.name) return { ...report, game: null };
  return {
    ...report,
    game: {
      name: game.name,
      image: toHttpsUrl(game.imageUri) ?? toHttpsUrl(title?.image_url),
      details: game.sysDescription ?? undefined,
      platform: PLATFORMS.get(platform ?? 0) ?? 'Nintendo Switch',
      since: Date.parse(title?.since ?? '') || null,
    },
  };
}

async function requestPresence(presenceId: string): Promise<Response> {
  try {
    return await fetch(PRESENCE_URL + presenceId, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      // A redirect could lead anywhere, so it counts as a failed answer.
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT),
    });
  } catch (error) {
    if (isTimeout(error)) {
      throw new NxapiError('nxapi took too long to answer.', RETRY_AFTER_TIMEOUT);
    }
    throw new NxapiError('nxapi can’t be reached right now.');
  }
}

function toNxapiError(response: Response, body: unknown): NxapiError {
  const retryAfter = (Number(response.headers.get('Retry-After')) || 0) * SECOND;
  const { data } = errorResponse.safeParse(body);
  if (data) return new NxapiError(`nxapi says: ${data.error_message}`, retryAfter);
  if (response.status === 404) {
    return new NxapiError(
      'nxapi has no presence for that URL. Check that its presence setup says Completed.',
      retryAfter,
    );
  }
  return new NxapiError(`nxapi answered HTTP ${String(response.status)}.`, retryAfter);
}
