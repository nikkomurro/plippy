// Encrypts what's stored about people, so looking through this app's storage on Cloudflare shows
// nothing readable. The key is a Cloudflare secret: the app can use it, but nobody can look it up.
// Also signs session cookies, so made-up ones are turned away without looking anything up.

const toBytes = text => new TextEncoder().encode(text);
const importKey = env => crypto.subtle.importKey('raw', Uint8Array.fromBase64(env.DATA_KEY), 'AES-GCM', false, ['encrypt', 'decrypt']);

/** The result only decrypts with the same `id`, so nobody's data can be passed off as someone else's. */
export async function encrypt(env, id, text) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: toBytes(id) }, await importKey(env), toBytes(text));
    return { iv, data };
}

/** Throws if the key is wrong or the data was changed. */
export async function decrypt(env, id, { iv, data }) {
    const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: toBytes(id) }, await importKey(env), data);
    return new TextDecoder().decode(bytes);
}

/** A separate key made from the same secret, since one key shouldn't do two jobs. */
async function getSigningKey(env) {
    const secret = await crypto.subtle.importKey('raw', Uint8Array.fromBase64(env.DATA_KEY), 'HKDF', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
        { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: toBytes('sessions') },
        secret, { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign', 'verify']);
}

export async function sign(env, text) {
    return new Uint8Array(await crypto.subtle.sign('HMAC', await getSigningKey(env), toBytes(text))).toHex();
}

/** `signature` has to be hexadecimal. */
export const isSigned = async (env, text, signature) =>
    crypto.subtle.verify('HMAC', await getSigningKey(env), Uint8Array.fromHex(signature), toBytes(text));
