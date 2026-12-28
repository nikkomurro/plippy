import { bodyLimit } from 'hono/body-limit';
import { getCookie } from 'hono/cookie';
import { defineMiddleware } from 'hono/handler';

import type { SignInProblem } from '../../shared/api';
import { Accounts } from '../accounts';
import { toNetwork } from '../security/network';
import { verifySession, type Session } from '../security/session-token';
import { SESSION_COOKIE } from './cookies';
import { ApiError } from './errors';

const MAX_BODY_BYTES = 5_000;
const SAFE_METHODS = ['GET', 'HEAD'];

export interface AppEnv {
  Bindings: Env;
  Variables: {
    accounts: Accounts;
    session: Session;
  };
}

/** API answers are about one person, so nothing may keep them. */
export const addSecurityHeaders = defineMiddleware(async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store');
  c.header('X-Content-Type-Options', 'nosniff');
});

/**
 * Browsers say which site a change comes from, so other sites can't make changes for someone. Hono's
 * own csrf() checks this for form posts only.
 */
export const requireSameOrigin = defineMiddleware(async (c, next) => {
  const isAllowed =
    SAFE_METHODS.includes(c.req.method) || c.req.header('Origin') === new URL(c.req.url).origin;
  if (!isAllowed) throw new ApiError(403, 'wrong_origin', 'Not allowed.');
  await next();
});

export const limitBodySize = bodyLimit({
  maxSize: MAX_BODY_BYTES,
  onError: () => {
    throw new ApiError(413, 'too_large', 'That’s too much text.');
  },
});

/**
 * Checks the signature first, which costs nothing, then the rate limit, and only then asks the
 * Watcher. So neither made-up sessions nor a flood from a real one get as far as storage.
 */
export const requireSession = defineMiddleware<AppEnv>(async (c, next) => {
  const session = await verifySession(c.env.DATA_KEY, getCookie(c, SESSION_COOKIE, 'host') ?? '');
  if (!session) throw signedOut();

  const { success } = await c.env.API_LIMIT.limit({ key: session.watcherId });
  if (!success) {
    throw new ApiError(429, 'rate_limited', 'That’s a lot at once. Wait a minute and try again.');
  }

  const accounts = new Accounts(c.env);
  if (!(await accounts.getWatcher(session.watcherId).isSignedIn(session.secret))) {
    throw signedOut();
  }
  c.set('accounts', accounts);
  c.set('session', session);
  await next();
});

export const requireOwner = defineMiddleware<AppEnv>(async (c, next) => {
  if (c.var.session.watcherId !== c.var.accounts.ownerId) {
    throw new ApiError(403, 'not_owner', 'Only the owner can do that.');
  }
  await next();
});

/** Counted by network, because there's no account to count by yet. */
export const limitSignIns = defineMiddleware<AppEnv>(async (c, next) => {
  const network = toNetwork(c.req.header('CF-Connecting-IP') ?? '');
  const { success } = await c.env.SIGN_IN_LIMIT.limit({ key: network });
  if (!success) return c.redirect(toProblemPage('busy'));
  return next();
});

export const toProblemPage = (problem: SignInProblem): string => `/?problem=${problem}`;

const signedOut = (): ApiError => new ApiError(401, 'signed_out', 'Sign in first.');
