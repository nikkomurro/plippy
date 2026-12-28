import type { CookieOptions } from 'hono/utils/cookie';

import { MINUTE, SECOND } from '../../shared/time';
import { SESSION_DURATION } from '../sign-in';

export const SESSION_COOKIE = 'session';
/** Holds the value that ties Discord's answer to the browser that started the sign-in. */
export const STATE_COOKIE = 'state';

/** The `__Host-` prefix stops other subdomains and plain HTTP from setting these. */
const HOST_ONLY = {
  prefix: 'host',
  path: '/',
  secure: true,
  httpOnly: true,
  sameSite: 'Lax',
} as const satisfies CookieOptions;

export const SESSION_COOKIE_OPTIONS = { ...HOST_ONLY, maxAge: SESSION_DURATION / SECOND };
export const STATE_COOKIE_OPTIONS = { ...HOST_ONLY, maxAge: (10 * MINUTE) / SECOND };
