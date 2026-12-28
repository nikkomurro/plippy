// Discord's sign-in and the calls made with it.

const DISCORD = 'https://discord.com/api/v10';

export class DiscordError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

const userAgent = origin => `DiscordBot (${origin}, 1.0)`;

/** Tokens for someone who just came back from Discord's sign-in page. */
export const redeemCode = (env, origin, code) => requestTokens(env, origin, {
    grant_type: 'authorization_code', code, redirect_uri: `${origin}/auth/callback`,
});

/** Swaps tokens for new ones. The old ones stop working. */
export const renewTokens = (env, origin, tokens) => requestTokens(env, origin, {
    grant_type: 'refresh_token', refresh_token: tokens.refresh,
});

export const revokeTokens = (env, origin, tokens) => oauth(env, origin, '/oauth2/token/revoke', {
    token: tokens.refresh, token_type_hint: 'refresh_token',
});

export async function getUser(origin, tokens) {
    const user = await request(origin, tokens, '/users/@me');
    return { id: user.id, name: user.global_name ?? user.username };
}

/** Calls Discord as the signed-in person: a POST if there's a body, otherwise a GET. */
export async function request(origin, tokens, path, body) {
    const res = await fetch(DISCORD + path, {
        method: body ? 'POST' : 'GET',
        headers: {
            Authorization: `Bearer ${tokens.access}`,
            'Content-Type': 'application/json',
            'User-Agent': userAgent(origin),
        },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
    });
    const text = await res.text();
    if (!res.ok) throw new DiscordError(res.status, `Discord answered HTTP ${res.status}: ${text.slice(0, 200)}`);
    return text ? JSON.parse(text) : {};
}

async function requestTokens(env, origin, params) {
    const body = await oauth(env, origin, '/oauth2/token', params);
    return {
        access: body.access_token,
        refresh: body.refresh_token,
        expiresAt: Date.now() + body.expires_in * 1000,
    };
}

async function oauth(env, origin, path, params) {
    const res = await fetch(DISCORD + path, {
        method: 'POST',
        headers: { 'User-Agent': userAgent(origin) },
        body: new URLSearchParams({
            client_id: env.DISCORD_CLIENT_ID,
            client_secret: env.DISCORD_CLIENT_SECRET,
            ...params,
        }),
        signal: AbortSignal.timeout(15_000),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new DiscordError(res.status, `Discord refused the sign-in: ${body.error_description ?? body.error ?? res.status}`);
    return body;
}
