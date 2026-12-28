// Keeps everything about one person in one place and decides what their Discord status should be.

import { DurableObject } from 'cloudflare:workers';

import { toActivity } from './activity.mjs';
import { renewTokens, request, revokeTokens } from './discord.mjs';
import { decrypt, encrypt } from './encrypt.mjs';
import { fetchSwitch } from './nintendo.mjs';

const PRESENCE = 'https://nxapi-presence.fancy.org.uk/api/presence/';
const SESSIONS = '/users/@me/headless-sessions'; // a status set without a Discord app running
const MINUTE = 60_000;
const KEEP_ON_ERROR = 5 * MINUTE; // ride out short outages before clearing the status
const RENEW_AFTER = 15 * MINUTE; // Discord drops these by itself if they aren't renewed
const WAIT_AFTER_TIMEOUT = 5 * MINUTE;
const MANUAL_FOR = 4 * 60 * MINUTE;
const KEEP_UNUSED = 7 * 24 * 60 * MINUTE;
const MAX_RECENTS = 9;
const MAX_BROWSERS = 10;

const NOTHING = {
    owner: null, // { id, name } of the Discord account this belongs to
    browsers: [], // { hash, until } for each signed-in browser
    origin: '',
    tokens: null, // { access, refresh, expiresAt } from Discord; never leaves this object
    unusedSince: null, // when Discord access was found to be gone, or nothing was set up
    posted: null, // { token, activity, at } of the status Discord is showing now
    discordProblem: '',

    mode: 'off', // 'off' | 'manual' | 'auto'
    manual: null,
    endsAt: null,

    presenceUrl: '',
    account: '',
    recents: [],
    onSwitch: null, // what the Switch reports
    relabel: null, // shown in place of onSwitch until the Switch changes game
    checkedAt: null,
    lastSuccess: 0,
    retryAt: 0,
    problem: '',
};
const EMPTY = JSON.stringify(NOTHING);

export class Watcher extends DurableObject {
    #data;
    #saved = EMPTY;
    #last = Promise.resolve();

    constructor(ctx, env) {
        super(ctx, env);
        // If this fails, nothing else here runs. Starting empty instead would let the next person
        // to sign in become the owner.
        ctx.blockConcurrencyWhile(async () => {
            this.#data = { ...NOTHING, ...await this.#load() };
        });
    }

    async #load() {
        const stored = this.ctx.storage.kv.get('data');
        if (!stored) return NOTHING;
        this.#saved = await decrypt(this.env, this.ctx.id.toString(), stored);
        return JSON.parse(this.#saved);
    }

    async #save() {
        const text = JSON.stringify(this.#data);
        if (text === this.#saved) return;
        this.ctx.storage.kv.put('data', await encrypt(this.env, this.ctx.id.toString(), text));
        this.#saved = text;
    }

    /** Runs things one at a time, so they can't undo each other. */
    #queue(work) {
        const run = this.#last.then(work);
        this.#last = run.catch(() => {});
        return run;
    }

    /** Makes a change, then brings Discord in line and saves. */
    #change(work) {
        return this.#queue(async () => {
            try {
                await work(this.#data);
                await this.#publish();
            } finally {
                await this.#save();
            }
            return this.getState();
        });
    }

    getState() {
        const { owner, tokens, discordProblem, mode, endsAt, recents, presenceUrl, account, onSwitch, relabel, checkedAt, problem } = this.#data;
        return {
            user: owner?.name ?? '',
            discord: Boolean(tokens),
            discordProblem,
            mode,
            showing: this.#showing,
            endsAt,
            recents,
            linked: Boolean(presenceUrl),
            account,
            onSwitch: onSwitch?.name ?? null,
            relabelled: Boolean(relabel),
            checkedAt,
            problem,
        };
    }

    get #showing() {
        const { mode, manual, onSwitch, relabel } = this.#data;
        if (mode === 'manual') return manual;
        if (mode === 'auto' && onSwitch) return { ...onSwitch, ...relabel };
        return null;
    }

    // ------------------------------------------------------------- what to show

    /** Called every minute. Returns false once this has gone unused for so long that it should be erased. */
    async check() {
        await this.#change(async data => {
            if (!data.owner) return;
            const unused = !data.tokens || (data.mode === 'off' && !data.presenceUrl);
            data.unusedSince = unused ? data.unusedSince ?? Date.now() : null;
            if (!data.tokens) return;
            // Nothing tells us when you stop playing a game you picked, so don't leave it up forever.
            if (data.mode === 'manual' && Date.now() >= data.endsAt) this.#start(data.presenceUrl ? 'auto' : 'off');
            if (data.mode === 'auto' && Date.now() >= data.retryAt) await this.#look();
        });
        const { unusedSince } = this.#data;
        return !unusedSince || Date.now() - unusedSince < KEEP_UNUSED;
    }

    #start(mode) {
        Object.assign(this.#data, {
            mode, manual: null, endsAt: null, onSwitch: null, relabel: null,
            checkedAt: null, lastSuccess: Date.now(), retryAt: 0, problem: '',
        });
    }

    async #look() {
        const data = this.#data;
        try {
            const { game, hidden, updatedAt } = await fetchSwitch({ url: data.presenceUrl });
            const sameGame = game?.name === data.onSwitch?.name;
            if (!sameGame) data.relabel = null;
            // Without a start time, use the last update from when this game was first seen.
            if (game) game.since = (sameGame && data.onSwitch?.since) || game.since || updatedAt;
            data.onSwitch = game;
            data.checkedAt = data.lastSuccess = Date.now();
            data.problem = hidden
                ? 'Your Switch isn’t sharing its status. On your profile, set Online-Status Display to all friends.' : '';
        } catch (err) {
            const timedOut = err.name === 'TimeoutError';
            data.problem = timedOut ? 'nxapi took too long to answer.' : err.message;
            data.retryAt = Date.now() + (timedOut ? WAIT_AFTER_TIMEOUT : (err.retryAfter ?? 0) * 1000);
            if (Date.now() - data.lastSuccess > KEEP_ON_ERROR) data.onSwitch = data.relabel = null;
        }
    }

    play(game) {
        return this.#change(data => {
            this.#start('manual');
            data.manual = { ...game, platform: 'Nintendo Switch 2', since: Date.now() };
            data.endsAt = Date.now() + MANUAL_FOR;
            this.#remember(game);
        });
    }

    stop() {
        return this.#change(() => this.#start('off'));
    }

    follow() {
        return this.#change(async data => {
            if (!data.presenceUrl) return;
            this.#start('auto');
            await this.#look();
        });
    }

    link(text) {
        return this.#change(async data => {
            // Uses only the ID, so nobody can make this app send requests anywhere else.
            const id = (text.startsWith(PRESENCE) ? text.slice(PRESENCE.length) : text).match(/^([0-9a-f]{16})(?![^/?#])/i)?.[1];
            if (!id) throw new Error(`That doesn’t look like a presence URL. It starts with ${PRESENCE}.`);
            const url = PRESENCE + id.toLowerCase();
            const { account } = await fetchSwitch({ url });
            Object.assign(data, { presenceUrl: url, account });
            this.#start('auto');
            await this.#look();
        });
    }

    unlink() {
        return this.#change(data => {
            Object.assign(data, { presenceUrl: '', account: '' });
            if (data.mode === 'auto') this.#start('off');
        });
    }

    /** Shows another game's name and art while the Switch stays in what it's in now. */
    relabel(game) {
        return this.#change(data => {
            if (!data.onSwitch) return;
            data.relabel = game && { name: game.name, image: game.image ?? data.onSwitch.image };
            if (game) this.#remember(game);
        });
    }

    #remember(game) {
        const others = this.#data.recents.filter(({ name, image }) => name !== game.name || image !== game.image);
        this.#data.recents = [game, ...others].slice(0, MAX_RECENTS);
    }

    // --------------------------------------------------------------- signing in

    async isSignedIn(session) {
        if (!session) return false;
        const hash = await sha256(session);
        return this.#data.browsers.some(browser => browser.hash === hash && browser.until > Date.now());
    }

    getUserId() {
        return this.#data.owner?.id ?? null;
    }

    /** Returns a secret that keeps this browser signed in. */
    async signIn(user, tokens, origin, seconds) {
        const secret = crypto.randomUUID() + crypto.randomUUID();
        const browser = { hash: await sha256(secret), until: Date.now() + seconds * 1000 };
        await this.#change(data => {
            if (data.owner && data.owner.id !== user.id) throw new Error('This belongs to someone else.');
            const others = data.browsers.filter(({ until }) => until > Date.now());
            Object.assign(data, {
                owner: user, browsers: [browser, ...others].slice(0, MAX_BROWSERS), origin, tokens, unusedSince: null, discordProblem: '',
            });
        });
        return secret;
    }

    async signOut(session) {
        const hash = await sha256(session);
        await this.#change(data => {
            data.browsers = data.browsers.filter(browser => browser.hash !== hash);
        });
    }

    /** Clears the status, disconnects Discord and deletes everything stored here. */
    erase() {
        return this.#queue(async () => {
            this.#start('off');
            await this.#publish();
            const { tokens, origin } = this.#data;
            if (tokens) {
                await revokeTokens(this.env, origin, tokens).catch(err => console.error('Couldn’t revoke the Discord sign-in:', err.message));
            }
            this.#data = { ...NOTHING };
            this.#saved = EMPTY;
            await this.ctx.storage.deleteAll();
        });
    }

    // ------------------------------------------------------------------ Discord

    async #publish() {
        const data = this.#data;
        if (!data.tokens) return;
        const showing = this.#showing;
        const activity = showing && {
            ...toActivity(showing), application_id: this.env.DISCORD_CLIENT_ID, platform: 'desktop',
        };
        const text = JSON.stringify(activity);
        const { posted } = data;
        const fresh = posted && Date.now() - posted.at < RENEW_AFTER;
        const settled = posted ? fresh && posted.activity === text : !activity;
        const expired = data.tokens.expiresAt < Date.now();
        if (settled && !expired) return;

        try {
            if (settled) {
                await this.#renew(); // so it's noticed when someone removes the app in Discord while not playing
            } else if (!activity) {
                await this.#end(posted);
                data.posted = null;
            } else if (!fresh || !await this.#update(posted, activity, text)) {
                const { token } = await this.#discord(SESSIONS, { activities: [activity] });
                data.posted = { token, activity: text, at: Date.now() };
                // Only now, so the status doesn't blink while it's renewed.
                if (posted) await this.#end(posted).catch(() => {});
            }
            data.discordProblem = '';
        } catch (err) {
            // The next check tries again.
            console.error('Discord:', err.message);
            data.discordProblem = err.name === 'TimeoutError' ? 'Discord took too long to answer.' : err.message;
        }
    }

    /** Returns false if Discord no longer knows this status and it has to be set anew. */
    async #update(posted, activity, text) {
        try {
            const { token } = await this.#discord(SESSIONS, { activities: [activity], token: posted.token });
            this.#data.posted = { token, activity: text, at: posted.at };
            return true;
        } catch (err) {
            if (isGone(err)) return false;
            throw err;
        }
    }

    async #end(posted) {
        try {
            await this.#discord(`${SESSIONS}/delete`, { token: posted.token });
        } catch (err) {
            if (!isGone(err)) throw err;
        }
    }

    async #discord(path, body) {
        if (this.#data.tokens.expiresAt < Date.now() + MINUTE) await this.#renew();
        try {
            return await request(this.#data.origin, this.#data.tokens, path, body);
        } catch (err) {
            if (err.status !== 401) throw err;
            await this.#renew();
            return request(this.#data.origin, this.#data.tokens, path, body);
        }
    }

    async #renew() {
        const data = this.#data;
        try {
            data.tokens = await renewTokens(this.env, data.origin, data.tokens);
            await this.#save(); // the old ones stop working, so don't risk losing these
        } catch (err) {
            if (err.status !== 400) throw err;
            data.tokens = data.posted = null;
            throw new Error('Discord ended the sign-in. Sign in again.');
        }
    }
}

/** True when Discord rejected a status token, rather than being busy or down. */
const isGone = err => err.status >= 400 && err.status < 500 && err.status !== 429;

async function sha256(text) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return new Uint8Array(digest).toHex();
}
