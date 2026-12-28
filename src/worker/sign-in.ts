import { DAY } from '../shared/time';
import { Accounts } from './accounts';
import { DiscordClient, type DiscordTokens } from './integrations/discord';
import type { Session } from './security/session-token';

export const SESSION_DURATION = 180 * DAY;

/**
 * Signs someone in with the code Discord sent them back with. Returns null when they're new and
 * every place is taken.
 */
export async function signIn(env: Env, code: string, redirectUri: string): Promise<Session | null> {
  const discord = new DiscordClient(env);
  const tokens = await discord.redeemCode(code, redirectUri);
  try {
    const session = await openAccount(env, discord, tokens);
    if (!session) await discord.revokeTokens(tokens);
    return session;
  } catch (error) {
    // Don't hold on to access to an account that isn't going to use the app.
    await discord.revokeTokens(tokens).catch(() => undefined);
    throw error;
  }
}

async function openAccount(
  env: Env,
  discord: DiscordClient,
  tokens: DiscordTokens,
): Promise<Session | null> {
  const accounts = new Accounts(env);
  const user = await discord.getUser(tokens);
  const watcherId = await accounts.admit(user.id);
  if (!watcherId) return null;

  const expiresAt = Date.now() + SESSION_DURATION;
  const secret = await accounts.getWatcher(watcherId).signIn(user, tokens, expiresAt);
  return { watcherId, secret };
}
