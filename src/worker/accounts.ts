import type { Members } from './members/members';
import type { Watcher } from './watcher/watcher';

const MEMBERS = 'members';

/** Finds people's Watchers, and keeps them in step with the list of who uses the app. */
export class Accounts {
  readonly #members: DurableObjectStub<Members>;
  readonly #watchers: Env['WATCHER'];

  constructor(env: Env) {
    this.#members = env.MEMBERS.get(env.MEMBERS.idFromName(MEMBERS));
    this.#watchers = env.WATCHER;
  }

  getWatcher(watcherId: string): DurableObjectStub<Watcher> {
    return this.#watchers.get(this.#watchers.idFromString(watcherId));
  }

  /** Returns the ID of someone's Watcher, or null when they're new and every place is taken. */
  async admit(userId: string): Promise<string | null> {
    // Can't be turned back into the Discord ID it's made from.
    const watcherId = this.#watchers.idFromName(userId).toString();
    return (await this.#members.admit(watcherId)) ? watcherId : null;
  }

  async list(): Promise<string[]> {
    return this.#members.list();
  }

  async remove(watcherId: string): Promise<void> {
    await this.getWatcher(watcherId).erase();
    await this.#members.remove(watcherId);
  }
}
