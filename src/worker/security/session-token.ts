import { toBytes, toHex } from './bytes';

/** `<watcher ID>.<secret>.<signature>` */
const TOKEN = /^(?<watcherId>[0-9a-f]{64})\.(?<secret>[\w-]+)\.(?<signature>[0-9a-f]{64})$/;

export interface Session {
  /** Which Watcher holds this person's data. */
  watcherId: string;
  /** Proves that this browser signed in. The Watcher knows its hash. */
  secret: string;
}

export async function signSession(key: string, { watcherId, secret }: Session): Promise<string> {
  const payload = `${watcherId}.${secret}`;
  const signature = await crypto.subtle.sign('HMAC', await deriveKey(key), toBytes(payload));
  return `${payload}.${toHex(signature)}`;
}

/**
 * Returns null for anything this app didn't sign. That keeps made-up tokens away from storage, where
 * each one would otherwise create a Watcher. The Watcher still has to confirm the secret.
 */
export async function verifySession(key: string, token: string): Promise<Session | null> {
  const { watcherId, secret, signature } = TOKEN.exec(token)?.groups ?? {};
  if (!watcherId || !secret || !signature) return null;
  const isValid = await crypto.subtle.verify(
    'HMAC',
    await deriveKey(key),
    Uint8Array.fromHex(signature),
    toBytes(`${watcherId}.${secret}`),
  );
  return isValid ? { watcherId, secret } : null;
}

/** Derived, because the same key shouldn't both encrypt and sign. */
async function deriveKey(key: string): Promise<CryptoKey> {
  const secret = await crypto.subtle.importKey('raw', Uint8Array.fromBase64(key), 'HKDF', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: toBytes('sessions') },
    secret,
    { name: 'HMAC', hash: 'SHA-256', length: 256 },
    false,
    ['sign', 'verify'],
  );
}
