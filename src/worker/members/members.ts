import { DurableObject } from 'cloudflare:workers';

const STORAGE_KEY = 'ids';

/**
 * Knows who uses the app, and so whether there's room for more. There's one of these objects. It
 * holds no names or Discord IDs, only the IDs of people's Watchers, which can't be traced back.
 */
export class Members extends DurableObject<Env> {
  readonly #ids: Set<string>;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.#ids = new Set(ctx.storage.kv.get<string[]>(STORAGE_KEY));
  }

  list(): string[] {
    return [...this.#ids];
  }

  /** Returns false when there's no room for someone new. */
  admit(id: string): boolean {
    if (this.#ids.has(id)) return true;
    if (this.#ids.size >= this.env.MAX_PEOPLE) return false;
    this.#ids.add(id);
    this.#save();
    return true;
  }

  remove(id: string): void {
    this.#ids.delete(id);
    this.#save();
  }

  #save(): void {
    this.ctx.storage.kv.put(STORAGE_KEY, this.list());
  }
}
