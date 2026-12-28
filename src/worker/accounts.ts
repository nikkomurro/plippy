import type { MemberList } from '../shared/api';
import type { Members, Refusal } from './members/members';
import type { Watcher } from './watcher/watcher';

/** The owner's Watcher has a fixed name. Everyone else's is named after their Discord ID. */
const OWNER = 'owner';
const MEMBERS = 'members';

export type Admission = { ok: true; watcherId: string } | { ok: false; refusal: Refusal };

/** Finds people's Watchers, and handles what involves more than one of them. */
export class Accounts {
  readonly ownerId: string;
  readonly members: DurableObjectStub<Members>;
  readonly #watchers: Env['WATCHER'];

  constructor(env: Env) {
    this.#watchers = env.WATCHER;
    this.members = env.MEMBERS.get(env.MEMBERS.idFromName(MEMBERS));
    this.ownerId = this.#toWatcherId(OWNER);
  }

  getWatcher(watcherId: string): DurableObjectStub<Watcher> {
    return this.#watchers.get(this.#watchers.idFromString(watcherId));
  }

  /** Decides where someone who just signed in belongs. The first person ever owns the app. */
  async admit(userId: string): Promise<Admission> {
    const personalId = this.#toWatcherId(userId);
    const currentOwner = await this.getWatcher(this.ownerId).getUserId();
    const ownerPersonalId = currentOwner
      ? this.#toWatcherId(currentOwner)
      : await this.members.getReservedFor();
    if (!ownerPersonalId || ownerPersonalId === personalId) {
      return { ok: true, watcherId: this.ownerId };
    }
    const refusal = await this.members.admit(personalId);
    return refusal ? { ok: false, refusal } : { ok: true, watcherId: personalId };
  }

  async removeMember(watcherId: string): Promise<MemberList> {
    await this.getWatcher(watcherId).erase();
    return this.members.remove(watcherId);
  }

  /** For when the owner leaves. Nobody would be left to run the app for the others, so all go. */
  async eraseEveryone(): Promise<void> {
    const { members } = await this.members.list();
    await Promise.all(members.map(({ id }) => this.getWatcher(id).erase()));
    const owner = this.getWatcher(this.ownerId);
    const userId = await owner.getUserId();
    if (userId) await this.members.closeAndReserveFor(this.#toWatcherId(userId));
    await owner.erase();
  }

  /** Can't be turned back into the name it was made from. */
  #toWatcherId(name: string): string {
    return this.#watchers.idFromName(name).toString();
  }
}
