import { randomHex, sha256Hex } from '../security/bytes';

const MAX_BROWSERS = 10;
const SECRET_BYTES = 32;

/** A signed-in browser. Only a hash of its secret is kept, so stored data can't be used to sign in. */
export interface BrowserSession {
  secretHash: string;
  expiresAt: number;
}

export async function createSession(
  expiresAt: number,
): Promise<{ secret: string; session: BrowserSession }> {
  const secret = randomHex(SECRET_BYTES);
  return { secret, session: { secretHash: await sha256Hex(secret), expiresAt } };
}

/** Adds a browser and drops expired ones, or the oldest when there are too many. */
export function addSession(
  sessions: readonly BrowserSession[],
  added: BrowserSession,
  now: number,
): BrowserSession[] {
  const current = sessions.filter((session) => session.expiresAt > now);
  return [added, ...current].slice(0, MAX_BROWSERS);
}

export async function hasSession(
  sessions: readonly BrowserSession[],
  secret: string,
  now: number,
): Promise<boolean> {
  const secretHash = await sha256Hex(secret);
  return sessions.some((session) => session.secretHash === secretHash && session.expiresAt > now);
}

export async function removeSession(
  sessions: readonly BrowserSession[],
  secret: string,
): Promise<BrowserSession[]> {
  const secretHash = await sha256Hex(secret);
  return sessions.filter((session) => session.secretHash !== secretHash);
}
