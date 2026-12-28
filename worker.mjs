// The online version: watches Switches and sets Discord statuses from Cloudflare, so no PC has
// to be on. This part answers the web page; watcher.mjs does the watching, one per person.

import { getUser, redeemCode, revokeTokens } from './discord.mjs';
import { isSigned, sign } from './encrypt.mjs';
import { searchGames } from './nintendo.mjs';

export { Members } from './members.mjs';
export { Watcher } from './watcher.mjs';

const SCOPES = 'identify openid sdk.social_layer_presence';
const STAY_SIGNED_IN = 180 * 24 * 60 * 60; // seconds
const MAX_BODY = 5_000; // bytes
const PICTURES = /^https:\/\/[\w-]+\.nintendo\.(com|eu)\//; // where the game search's pictures are

// The first person to sign in owns the app. Everyone else's Watcher is found by their Discord ID.
const OWNER = 'owner';
const getId = (env, who) => env.WATCHER.idFromName(who).toString(); // can't be turned back into a Discord ID
const getWatcher = (env, id) => env.WATCHER.get(env.WATCHER.idFromString(id));
const getMembers = env => env.MEMBERS.get(env.MEMBERS.idFromName('members'));

export default {
    /** Runs every minute; see "triggers" in wrangler.jsonc. */
    async scheduled(event, env) {
        const { people } = await getMembers(env).get();
        const checks = people.map(async ({ id }) => {
            if (!await getWatcher(env, id).check()) await removeMember(env, id);
        });
        checks.push(getWatcher(env, getId(env, OWNER)).check());
        for (const { reason } of await Promise.allSettled(checks)) {
            if (reason) console.error('Check failed:', reason.message);
        }
    },

    async fetch(req, env) {
        const url = new URL(req.url);
        const [, folder, page] = url.pathname.split('/');
        if (folder === 'auth') {
            const { success } = await env.SIGN_IN_LIMIT.limit({ key: getNetwork(req) });
            if (!success) return redirect('/?problem=busy');
            if (page === 'sign-in') return startSignIn(url, env);
            if (page === 'callback') return finishSignIn(req, url, env);
        }
        if (folder !== 'api') return new Response('Not found', { status: 404 });
        try {
            return await api(page, req, url, env);
        } catch (err) {
            // Plain errors are worded for people. Anything else is a fault in here, so keep it in here.
            if (err.name === 'Error') return json({ error: err.message }, 400);
            console.error('Request failed:', err.name, err.message);
            return json({ error: err.name === 'TimeoutError' ? 'That took too long. Try again.' : 'Something went wrong. Try again.' }, 400);
        }
    },
};

async function removeMember(env, id) {
    await getWatcher(env, id).erase();
    return getMembers(env).remove(id);
}

async function api(action, req, url, env) {
    if (req.method === 'POST' && req.headers.get('Origin') !== url.origin) return json({ error: 'Not allowed.' }, 403);
    const [, session, id, secret, signature] = readCookie(req, 'session').match(/^(([0-9a-f]{64})\.([\w-]+))\.([0-9a-f]{64})$/) ?? [];
    if (!session || !await isSigned(env, session, signature)) return json({ error: 'Sign in first.' }, 401);
    const { success } = await env.ACTION_LIMIT.limit({ key: id });
    if (!success) return json({ error: 'That’s a lot at once. Wait a minute and try again.' }, 429);
    const watcher = getWatcher(env, id);
    if (!await watcher.isSignedIn(secret)) return json({ error: 'Sign in first.' }, 401);
    const isOwner = id === getId(env, OWNER);

    const withState = async state => json({ ...await state, isOwner });
    const withPeople = async members => {
        const { people, max, open } = await members;
        return json({ people, max, open });
    };

    if (req.method === 'POST') {
        const body = await readBody(req);
        const actions = {
            play: () => withState(watcher.play(readGame(body))),
            stop: () => withState(watcher.stop()),
            follow: () => withState(watcher.follow()),
            link: () => withState(watcher.link(typeof body.url === 'string' ? body.url.trim() : '')),
            unlink: () => withState(watcher.unlink()),
            relabel: () => withState(watcher.relabel(body.name ? readGame(body) : null)),
            async 'sign-out'() {
                await watcher.signOut(secret);
                return json({}, 200, setCookie('session', '', 0));
            },
            async erase() {
                if (isOwner) {
                    // Nobody would be left to run it for them, so everyone goes.
                    const { people } = await getMembers(env).get();
                    await Promise.all(people.map(person => getWatcher(env, person.id).erase()));
                    await getMembers(env).clear(getId(env, await watcher.getUserId()));
                    await watcher.erase();
                } else {
                    await removeMember(env, id);
                }
                return json({});
            },
        };
        const ownerActions = {
            open: () => withPeople(getMembers(env).setOpen(Boolean(body.on))),
            async remove() {
                const members = await getMembers(env).get();
                const known = members.people.some(person => person.id === body.id);
                return withPeople(known ? removeMember(env, body.id) : members);
            },
        };
        if (isOwner) Object.assign(actions, ownerActions);
        return Object.hasOwn(actions, action) ? actions[action]() : json({ error: 'Not found.' }, 404);
    }
    if (action === 'state') return withState(watcher.getState());
    if (action === 'people' && isOwner) return withPeople(getMembers(env).get());
    if (action === 'search') {
        const query = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
        return json(query ? await searchGames(query) : []);
    }
    return json({ error: 'Not found.' }, 404);
}

async function readBody(req) {
    const size = req.headers.get('Content-Length');
    const body = size && Number(size) <= MAX_BODY ? await req.json().catch(() => null) : null;
    if (!body || typeof body !== 'object') throw new Error('The app didn’t understand that. Reload the page and try again.');
    return body;
}

function readGame({ name, image }) {
    if (typeof name !== 'string' || !name.trim()) throw new Error('Pick a game first.');
    const usable = typeof image === 'string' && PICTURES.test(image) && image.length < 500;
    return { name: name.trim().slice(0, 128), image: usable ? image : null };
}

// ------------------------------------------------------------ signing in with Discord

function startSignIn(url, env) {
    const state = crypto.randomUUID();
    const page = new URL('https://discord.com/oauth2/authorize');
    page.search = new URLSearchParams({
        client_id: env.DISCORD_CLIENT_ID,
        response_type: 'code',
        redirect_uri: `${url.origin}/auth/callback`,
        scope: SCOPES,
        state,
    });
    return redirect(page.href, setCookie('state', state, 600));
}

async function finishSignIn(req, url, env) {
    const state = readCookie(req, 'state');
    const code = url.searchParams.get('code');
    // The state cookie proves this browser started the sign-in.
    if (!code || !state || state !== url.searchParams.get('state')) return redirect('/?problem=cancelled');
    let tokens;
    try {
        tokens = await redeemCode(env, url.origin, code);
        const user = await getUser(url.origin, tokens);
        const personal = getId(env, user.id);
        const ownerId = await getWatcher(env, getId(env, OWNER)).getUserId();
        const owner = ownerId ? getId(env, ownerId) : (await getMembers(env).get()).owner;
        const isOwner = !owner || owner === personal;
        const id = isOwner ? getId(env, OWNER) : personal;
        const problem = isOwner ? null : await getMembers(env).admit(id);
        if (problem) {
            await revokeTokens(env, url.origin, tokens);
            return redirect(`/?problem=${problem}`);
        }
        const secret = await getWatcher(env, id).signIn(user, tokens, url.origin, STAY_SIGNED_IN);
        const session = `${id}.${secret}`;
        const signature = await sign(env, session);
        return redirect('/', setCookie('session', `${session}.${signature}`, STAY_SIGNED_IN), setCookie('state', '', 0));
    } catch (err) {
        console.error('Sign-in failed:', err.message);
        if (tokens) await revokeTokens(env, url.origin, tokens).catch(() => {});
        return redirect('/?problem=failed');
    }
}

function redirect(location, ...cookies) {
    const headers = new Headers({ Location: location, 'Cache-Control': 'no-store' });
    for (const cookie of cookies) headers.append('Set-Cookie', cookie);
    return new Response(null, { status: 302, headers });
}

const setCookie = (name, value, seconds) =>
    `__Host-${name}=${value}; Path=/; Max-Age=${seconds}; Secure; HttpOnly; SameSite=Lax`;

const readCookie = (req, name) =>
    (req.headers.get('Cookie') ?? '').match(new RegExp(`(?:^|;\\s*)__Host-${name}=([^;]+)`))?.[1] ?? '';

/** The visitor's address, or for IPv6 the half that stays the same, since one person has billions of those. */
function getNetwork(req) {
    const address = req.headers.get('CF-Connecting-IP') ?? '';
    return address.includes(':') ? address.split(':').slice(0, 4).join(':') : address;
}

const json = (value, status = 200, cookie) => Response.json(value, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...(cookie && { 'Set-Cookie': cookie }) },
});
