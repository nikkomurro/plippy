import { randomHex, sha256Hex } from '../security/bytes';

const MAX_BROWSERS = 10;
const SECRET_BYTES = 32;

/** A signed-in browser. Only a hash of its secret is kept, so stored data can't be used to sign in. */
export interface BrowserSession {
  secretHash: string;
  expiresAt: number;
}

/** Adds a browser and drops expired ones, or the oldest when there are too many. */
export async function addSession(
  sessions: readonly BrowserSession[],
  expiresAt: number,
  now: number,
): Promise<{ secret: string; sessions: BrowserSession[] }> {
  const secret = randomHex(SECRET_BYTES);
  const added = { secretHash: await sha256Hex(secret), expiresAt };
  const current = sessions.filter((session) => session.expiresAt > now);
  return { secret, sessions: [added, ...current].slice(0, MAX_BROWSERS) };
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
