// Looks up games on Nintendo's store, and what a Switch is playing via nxapi.

const USER_AGENT = 'plippy/1.0';
const PLATFORMS = { 1: 'Nintendo Switch', 2: 'Nintendo Switch 2' };
const STALE_AFTER = 150 * 60_000; // an online console refreshes its presence about hourly

/** Searches Nintendo's European store, which also lists the older games in the Classics apps. */
export async function searchGames(query) {
    // Punctuation has special meanings in this search, like NieR:Automata's colon.
    const text = query.replace(/[^\p{L}\p{M}\p{N}'’.]+/gu, ' ').trim();
    if (!text) return [];
    const url = new URL('https://searching.nintendo-europe.com/en/select');
    url.search = new URLSearchParams({
        q: text,
        fq: 'type:GAME',
        fl: 'title,image_url_sq_s,image_url,system_names_txt',
        rows: 40,
        wt: 'json',
    });
    const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Nintendo's store search answered HTTP ${res.status}.`);

    // Nintendo's order is by relevance alone, which can put a 3DS game above its Switch
    // version. Keep it, but with full matches first and Switch games ahead among those.
    const words = simplify(query).split(' ');
    const rank = ({ name, system }) => {
        const title = simplify(name);
        return (words.every(word => title.includes(word)) ? 0 : 2) + (system.startsWith('Nintendo Switch') ? 0 : 1);
    };
    const { response } = await res.json();
    return response.docs
        .filter(game => game.title && game.system_names_txt?.[0] !== 'Smart device')
        .map(game => ({
            name: game.title,
            image: httpsUrl(game.image_url_sq_s ?? game.image_url),
            system: game.system_names_txt?.[0] ?? '',
        }))
        .sort((a, b) => rank(a) - rank(b))
        .slice(0, 12);
}

const simplify = text => text.normalize('NFD').toLowerCase()
    .replace(/[\p{M}'’]/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function httpsUrl(value) {
    const text = value?.startsWith('//') ? `https:${value}` : value;
    return text?.startsWith('https://') ? text : null;
}

/** Asks nxapi, and turns its error replies into errors. */
export async function requestJson({ url, headers }) {
    const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', ...headers },
        redirect: 'manual', // never go anywhere else
        signal: AbortSignal.timeout(30_000),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
        const err = new Error(body?.error_message ? `nxapi says: ${body.error_message}`
            : res.status === 404 ? 'nxapi has no presence for that URL. Check that its presence setup says Completed.'
            : `nxapi answered HTTP ${res.status}.`);
        err.retryAfter = Number(res.headers.get('retry-after')) || 0;
        throw err;
    }
    return body;
}

/** `game` is null when the Switch is off or on the HOME Menu. */
export async function fetchSwitch(source) {
    const body = await requestJson(source);
    const presence = body?.friend?.presence;
    if (!presence) throw new Error("That address didn’t return what a Switch is playing.");

    const playing = ['ONLINE', 'PLAYING'].includes(presence.state) && presence.game?.name;
    const stale = presence.updatedAt && Date.now() - presence.updatedAt * 1000 > STALE_AFTER;
    return {
        account: body.friend.name ?? '',
        hidden: presence.updatedAt === 0, // not shared with the account that's watching
        updatedAt: presence.updatedAt * 1000,
        game: !playing || stale ? null : {
            name: presence.game.name,
            image: httpsUrl(presence.game.imageUri) ?? httpsUrl(body.title?.image_url),
            details: presence.game.sysDescription,
            platform: PLATFORMS[presence.platform] ?? 'Nintendo Switch',
            since: Date.parse(body.title?.since) || null,
        },
    };
}
