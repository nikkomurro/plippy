import { decrypt, encrypt, type Encrypted } from '../security/encryption';

const STORAGE_KEY = 'data';

/** Keeps one text in a Durable Object's storage, readable only with the app's key. */
export class EncryptedStore {
  readonly #storage: DurableObjectStorage;
  readonly #key: string;
  readonly #ownerId: string;
  #saved: string | null = null;

  /** `ownerId` ties the stored value to its object, so it can't be swapped with another's. */
  constructor(storage: DurableObjectStorage, key: string, ownerId: string) {
    this.#storage = storage;
    this.#key = key;
    this.#ownerId = ownerId;
  }

  /** Throws when the value was changed or the key is wrong. */
  async load(): Promise<string | null> {
    const stored = this.#storage.kv.get<Encrypted>(STORAGE_KEY);
    this.#saved = stored ? await decrypt(this.#key, this.#ownerId, stored) : null;
    return this.#saved;
  }

  async save(text: string): Promise<void> {
    if (text === this.#saved) return;
    this.#storage.kv.put(STORAGE_KEY, await encrypt(this.#key, this.#ownerId, text));
    this.#saved = text;
  }

  async clear(): Promise<void> {
    await this.#storage.deleteAll();
    this.#saved = null;
  }
}
