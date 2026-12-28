import { Hono, type Context } from 'hono';
import { deleteCookie } from 'hono/cookie';

import type { AccountState, FoundGame } from '../../shared/api';
import { NintendoStoreError, searchGames } from '../integrations/nintendo-store';
import type { Watcher } from '../watcher/watcher';
import { SESSION_COOKIE, SESSION_COOKIE_OPTIONS } from './cookies';
import { ApiError } from './errors';
import { gameInput, linkInput, readBody, readQuery } from './input';
import {
  addSecurityHeaders,
  limitBodySize,
  requireSameOrigin,
  requireSession,
  type AppEnv,
} from './middleware';

type ApiContext = Context<AppEnv>;

export const apiRoutes = new Hono<AppEnv>();

apiRoutes.use(addSecurityHeaders, requireSameOrigin, requireSession, limitBodySize);

apiRoutes.get('/state', async (c) => sendState(c, await getWatcher(c).getState()));

apiRoutes.put('/link', async (c) => {
  const { url: presenceId } = await readBody(c.req, linkInput);
  const result = await getWatcher(c).link(presenceId);
  if (!result.ok) throw new ApiError(422, 'link_failed', result.message);
  return sendState(c, result.state);
});

apiRoutes.delete('/link', async (c) => sendState(c, await getWatcher(c).unlink()));

apiRoutes.post('/pause', async (c) => sendState(c, await getWatcher(c).pause()));

apiRoutes.post('/resume', async (c) => sendState(c, await getWatcher(c).resume()));

apiRoutes.put('/label', async (c) => {
  const game = await readBody(c.req, gameInput);
  return sendState(c, await getWatcher(c).relabel(game));
});

apiRoutes.delete('/label', async (c) => sendState(c, await getWatcher(c).relabel(null)));

apiRoutes.get('/games', async (c) => {
  try {
    return c.json<FoundGame[]>(await searchGames(readQuery(c.req)));
  } catch (error) {
    if (!(error instanceof NintendoStoreError)) throw error;
    console.error('Game search failed:', error.message);
    throw new ApiError(502, 'search_failed', 'Nintendo’s store isn’t answering. Try again later.');
  }
});

apiRoutes.delete('/session', async (c) => {
  await getWatcher(c).signOut(c.var.session.secret);
  return endSession(c);
});

apiRoutes.delete('/account', async (c) => {
  await c.var.accounts.remove(c.var.session.watcherId);
  return endSession(c);
});

const getWatcher = (c: ApiContext): DurableObjectStub<Watcher> =>
  c.var.accounts.getWatcher(c.var.session.watcherId);

const sendState = (c: ApiContext, state: AccountState): Response => c.json(state);

function endSession(c: ApiContext): Response {
  deleteCookie(c, SESSION_COOKIE, SESSION_COOKIE_OPTIONS);
  return c.body(null, 204);
}
