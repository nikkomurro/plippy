import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';

import { DiscordClient } from '../integrations/discord';
import { signSession } from '../security/session-token';
import { signIn } from '../sign-in';
import {
  SESSION_COOKIE,
  SESSION_COOKIE_OPTIONS,
  STATE_COOKIE,
  STATE_COOKIE_OPTIONS,
} from './cookies';
import { addSecurityHeaders, limitSignIns, toProblemPage, type AppEnv } from './middleware';

export const authRoutes = new Hono<AppEnv>();

authRoutes.use(addSecurityHeaders, limitSignIns);

authRoutes.get('/sign-in', (c) => {
  const state = crypto.randomUUID();
  setCookie(c, STATE_COOKIE, state, STATE_COOKIE_OPTIONS);
  return c.redirect(new DiscordClient(c.env).getAuthorizeUrl(getRedirectUri(c), state));
});

authRoutes.get('/callback', async (c) => {
  const expectedState = getCookie(c, STATE_COOKIE, 'host');
  const { code, state } = c.req.query();
  deleteCookie(c, STATE_COOKIE, STATE_COOKIE_OPTIONS);
  // Without this check, another site could sign someone in to an account that isn't theirs.
  if (!code || !expectedState || state !== expectedState)
    return c.redirect(toProblemPage('cancelled'));

  try {
    const result = await signIn(c.env, code, getRedirectUri(c));
    if (!result.ok) return c.redirect(toProblemPage(result.refusal));
    const token = await signSession(c.env.DATA_KEY, result.session);
    setCookie(c, SESSION_COOKIE, token, SESSION_COOKIE_OPTIONS);
    return c.redirect('/');
  } catch (error) {
    console.error('Sign-in failed:', String(error));
    return c.redirect(toProblemPage('failed'));
  }
});

const getRedirectUri = (c: Context): string => new URL('/auth/callback', c.req.url).href;
