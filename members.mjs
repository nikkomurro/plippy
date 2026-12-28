// Who may use this app besides its owner. Holds no names or Discord IDs, only which Watcher is theirs.

import { DurableObject } from 'cloudflare:workers';

const MAX_PEOPLE = 30; // about half of what Cloudflare's free plan can check every minute

export class Members extends DurableObject {
    #data;

    constructor(ctx, env) {
        super(ctx, env);
        const { open = true, people = [], owner = null } = ctx.storage.kv.get('data') ?? {};
        this.#data = { open, people, owner };
    }

    #save() {
        this.ctx.storage.kv.put('data', this.#data);
        return this.get();
    }

    /** `people` are { id, joined }, with their Watcher's ID; `open` is whether new ones can join;
     *  `owner` is who may own the app again after erasing it. */
    get() {
        return { ...this.#data, max: MAX_PEOPLE };
    }

    setOpen(open) {
        this.#data.open = open;
        return this.#save();
    }

    /** Returns why someone can't come in, or null if they can. */
    admit(id) {
        const { people } = this.#data;
        if (people.some(person => person.id === id)) return null;
        if (!this.#data.open) return 'closed';
        if (people.length >= MAX_PEOPLE) return 'full';
        people.push({ id, joined: Date.now() });
        this.#save();
        return null;
    }

    remove(id) {
        this.#data.people = this.#data.people.filter(person => person.id !== id);
        return this.#save();
    }

    /** For when the owner erases everything. Without this the next stranger to sign in would own the app. */
    clear(owner) {
        this.#data = { open: false, people: [], owner };
        this.#save();
    }
}
