/** Turns what the client sends into values the rest of the app can trust. */

import type { HonoRequest } from 'hono';
import * as z from 'zod';

import type { Game } from '../../shared/api';
import { parsePresenceId, PRESENCE_URL } from '../integrations/nxapi';
import { ApiError } from './errors';

/** Discord's limit for the name of a game. */
const MAX_NAME_LENGTH = 128;
const MAX_IMAGE_LENGTH = 500;
const MAX_QUERY_LENGTH = 100;
/** Where the pictures from the game search are. */
const NINTENDO_IMAGE = /^https:\/\/[\w-]+\.nintendo\.(com|eu)\//;

export const gameInput: z.ZodType<Game> = z.object({
  name: z
    .string('Pick a game first.')
    .trim()
    .min(1, 'Pick a game first.')
    .transform((name) => name.slice(0, MAX_NAME_LENGTH)),
  // Discord loads this picture for everyone who sees the profile, so it can't be just any address.
  image: z.string().max(MAX_IMAGE_LENGTH).regex(NINTENDO_IMAGE).nullable().catch(null),
});

export const linkInput = z.object({
  url: z
    .string('Paste your presence URL first.')
    .trim()
    .transform((url, context) => {
      const presenceId = parsePresenceId(url);
      if (presenceId) return presenceId;
      const message = `That doesn’t look like a presence URL. It starts with ${PRESENCE_URL}.`;
      context.addIssue({ code: 'custom', message });
      return z.NEVER;
    }),
});

export const membershipInput = z.object({ isOpen: z.boolean() });

export async function readBody<T>(request: HonoRequest, schema: z.ZodType<T>): Promise<T> {
  if (!request.header('Content-Type')?.startsWith('application/json')) {
    throw new ApiError(415, 'unsupported_type', 'Send JSON.');
  }
  const body: unknown = await request.json().catch(() => undefined);
  const result = schema.safeParse(body);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const message = issue?.path.length ? issue.message : 'Reload the page and try again.';
  throw new ApiError(400, 'invalid_input', message);
}

export const readQuery = (request: HonoRequest): string =>
  (request.query('q') ?? '').trim().slice(0, MAX_QUERY_LENGTH);
