import { Hono, type Context } from 'hono';
import { deleteCookie } from 'hono/cookie';

import type { AccountState, FoundGame, MemberList } from '../../shared/api';
import { NintendoStoreError, searchGames } from '../integrations/nintendo-store';
import type { Watcher, WatcherState } from '../watcher/watcher';
import { SESSION_COOKIE, SESSION_COOKIE_OPTIONS } from './cookies';
import { ApiError } from './errors';
import { gameInput, linkInput, membershipInput, readBody, readQuery } from './input';
import {
  addSecurityHeaders,
  limitBodySize,
  requireOwner,
  requireSameOrigin,
  requireSession,
  type AppEnv,
} from './middleware';

type ApiContext = Context<AppEnv>;

export const apiRoutes = new Hono<AppEnv>();

apiRoutes.use(addSecurityHeaders, requireSameOrigin, requireSession, limitBodySize);
apiRoutes.use('/members/*', requireOwner);

apiRoutes.get('/state', async (c) => sendState(c, await getWatcher(c).getState()));

apiRoutes.put('/game', async (c) => {
  const game = await readBody(c.req, gameInput);
  return sendState(c, await getWatcher(c).pickGame(game));
});

apiRoutes.post('/stop', async (c) => sendState(c, await getWatcher(c).stop()));

apiRoutes.post('/follow', async (c) => sendState(c, await getWatcher(c).follow()));

apiRoutes.put('/link', async (c) => {
  const { url: presenceId } = await readBody(c.req, linkInput);
  const result = await getWatcher(c).link(presenceId);
  if (!result.ok) throw new ApiError(422, 'link_failed', result.message);
  return sendState(c, result.state);
});

apiRoutes.delete('/link', async (c) => sendState(c, await getWatcher(c).unlink()));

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
  const { accounts, session } = c.var;
  if (isOwner(c)) await accounts.eraseEveryone();
  else await accounts.removeMember(session.watcherId);
  return endSession(c);
});

apiRoutes.get('/members', async (c) => c.json<MemberList>(await c.var.accounts.members.list()));

apiRoutes.patch('/members', async (c) => {
  const { isOpen } = await readBody(c.req, membershipInput);
  return c.json<MemberList>(await c.var.accounts.members.setOpen(isOpen));
});

apiRoutes.delete('/members/:id', async (c) => {
  const id = c.req.param('id');
  const { members } = await c.var.accounts.members.list();
  // The ID leads straight to someone's data, so it has to be a member's and not, say, the owner's.
  if (!members.some((member) => member.id === id)) {
    throw new ApiError(404, 'no_member', 'That person has already left.');
  }
  return c.json<MemberList>(await c.var.accounts.removeMember(id));
});

const getWatcher = (c: ApiContext): DurableObjectStub<Watcher> =>
  c.var.accounts.getWatcher(c.var.session.watcherId);

const isOwner = (c: ApiContext): boolean => c.var.session.watcherId === c.var.accounts.ownerId;

const sendState = (c: ApiContext, state: WatcherState): Response =>
  c.json<AccountState>({ ...state, isOwner: isOwner(c) });

function endSession(c: ApiContext): Response {
  deleteCookie(c, SESSION_COOKIE, SESSION_COOKIE_OPTIONS);
  return c.body(null, 204);
}
