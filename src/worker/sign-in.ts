import { DAY } from '../shared/time';
import { Accounts } from './accounts';
import { DiscordClient, type DiscordTokens } from './integrations/discord';
import type { Refusal } from './members/members';
import type { Session } from './security/session-token';

export const SESSION_DURATION = 180 * DAY;

export type SignInResult = { ok: true; session: Session } | { ok: false; refusal: Refusal };

/** Signs someone in with the code Discord sent them back with. */
export async function signIn(env: Env, code: string, redirectUri: string): Promise<SignInResult> {
  const discord = new DiscordClient(env);
  const tokens = await discord.redeemCode(code, redirectUri);
  try {
    const result = await openAccount(env, discord, tokens);
    if (!result.ok) await discord.revokeTokens(tokens);
    return result;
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
): Promise<SignInResult> {
  const accounts = new Accounts(env);
  const user = await discord.getUser(tokens);
  const admission = await accounts.admit(user.id);
  if (!admission.ok) return admission;

  const { watcherId } = admission;
  const expiresAt = Date.now() + SESSION_DURATION;
  const secret = await accounts.getWatcher(watcherId).signIn(user, tokens, expiresAt);
  // Happens when two people are the first to sign in at the same moment. Only one can own the app.
  if (!secret) throw new Error('This account belongs to someone else.');
  return { ok: true, session: { watcherId, secret } };
}
