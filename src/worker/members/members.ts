import { DurableObject } from 'cloudflare:workers';

import type { MemberList } from '../../shared/api';

const STORAGE_KEY = 'data';
/** About half of what Cloudflare's free plan can check every minute. */
const CAPACITY = 30;

export type Refusal = 'closed' | 'full';

interface MembersRecord extends Omit<MemberList, 'capacity'> {
  /** The Watcher ID of the only person who may own the app again after erasing it. */
  reservedFor: string | null;
}

/**
 * Knows who uses the app besides its owner. There's one of these objects. It holds no names or
 * Discord IDs, only the IDs of people's Watchers, which can't be traced back.
 */
export class Members extends DurableObject<Env> {
  #record: MembersRecord;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.#record = ctx.storage.kv.get<MembersRecord>(STORAGE_KEY) ?? {
      isOpen: true,
      members: [],
      reservedFor: null,
    };
  }

  list(): MemberList {
    const { isOpen, members } = this.#record;
    return { isOpen, capacity: CAPACITY, members };
  }

  getReservedFor(): string | null {
    return this.#record.reservedFor;
  }

  setOpen(isOpen: boolean): MemberList {
    return this.#update({ isOpen });
  }

  /** Returns why someone can't join, or null when they're in. */
  admit(id: string): Refusal | null {
    const { isOpen, members } = this.#record;
    if (members.some((member) => member.id === id)) return null;
    if (!isOpen) return 'closed';
    if (members.length >= CAPACITY) return 'full';
    this.#update({ members: [...members, { id, joinedAt: Date.now() }] });
    return null;
  }

  remove(id: string): MemberList {
    return this.#update({ members: this.#record.members.filter((member) => member.id !== id) });
  }

  /** For when the owner leaves. Without a reservation, the next stranger would own the app. */
  closeAndReserveFor(id: string): void {
    this.#update({ isOpen: false, members: [], reservedFor: id });
  }

  #update(changes: Partial<MembersRecord>): MemberList {
    this.#record = { ...this.#record, ...changes };
    this.ctx.storage.kv.put(STORAGE_KEY, this.#record);
    return this.list();
  }
}
