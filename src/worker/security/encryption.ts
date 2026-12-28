import { toBytes, toText } from './bytes';

const ALGORITHM = 'AES-GCM';
/** The length AES-GCM is designed for. */
const IV_BYTES = 12;

export interface Encrypted {
  iv: Uint8Array<ArrayBuffer>;
  data: ArrayBuffer;
}

/** `context` isn't secret, but decrypting only works with the same one. `key` is 32 bytes in base64. */
export async function encrypt(key: string, context: string, text: string): Promise<Encrypted> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const data = await crypto.subtle.encrypt(
    { name: ALGORITHM, iv, additionalData: toBytes(context) },
    await importKey(key),
    toBytes(text),
  );
  return { iv, data };
}

/** Throws when the key or context is wrong, or the data was changed. */
export async function decrypt(
  key: string,
  context: string,
  { iv, data }: Encrypted,
): Promise<string> {
  const text = await crypto.subtle.decrypt(
    { name: ALGORITHM, iv, additionalData: toBytes(context) },
    await importKey(key),
    data,
  );
  return toText(text);
}

const importKey = (key: string): Promise<CryptoKey> =>
  crypto.subtle.importKey('raw', Uint8Array.fromBase64(key), ALGORITHM, false, [
    'encrypt',
    'decrypt',
  ]);
