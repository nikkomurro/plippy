const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const toBytes = (text: string): Uint8Array<ArrayBuffer> => encoder.encode(text);

export const toText = (bytes: ArrayBuffer): string => decoder.decode(bytes);

export const toHex = (bytes: ArrayBuffer): string => new Uint8Array(bytes).toHex();

export const randomHex = (byteCount: number): string =>
  crypto.getRandomValues(new Uint8Array(byteCount)).toHex();

export const sha256Hex = async (text: string): Promise<string> =>
  toHex(await crypto.subtle.digest('SHA-256', toBytes(text)));
