# Plippy

[![CI](https://github.com/nikkomurro/plippy/actions/workflows/ci.yml/badge.svg)](https://github.com/nikkomurro/plippy/actions/workflows/ci.yml)

Puts your Nintendo Switch game in your Discord status. Your PC can stay off, and it never asks for your Nintendo login. Works
with Switch 2 and Switch.

**[Open Plippy](https://app.plippy.workers.dev)** ·
[Setup guide](https://app.plippy.workers.dev/guide) ·
[What it stores](https://app.plippy.workers.dev/privacy)

![A Switch with a racing game on the left. On the right, the Discord profile that shows it.](src/client/public/card.png)

## How it works

Nintendo only shows what you're playing to your Switch friends. [nxapi](https://github.com/samuelthomas2774/nxapi), a community
project, has bots that can be that friend, and puts what they see at a web address: your presence URL. This app checks that
address once a minute and sets your Discord status. That's all it does.

Collections like Nintendo Classics only report their own name. For those, you can choose which game to show.

It's written in TypeScript and runs on Cloudflare Workers, with one Durable Object per person.

- [Architecture](docs/architecture.md): the parts, the flows and what happens when something fails
- [Security](docs/security.md): the threats, the defences and where they end
- [Decisions](docs/architecture.md#decisions): what was chosen, and why
- [Contributing](CONTRIBUTING.md): running it, the code guidelines and the tests

## Privacy and security

- **No Nintendo login.** You add nxapi's bot as a friend. Neither nxapi nor this app asks for your Nintendo password. nxapi does
  make your presence public to anyone who has its URL.
- **Encrypted storage.** The app has to keep each person's Discord permission, presence URL and current game, or it couldn't
  update their status while they're away. That's encrypted with AES-256-GCM. The person running the app sees how many people use
  it, not who.
- **The limit of that.** It protects people from a look through the storage, not from a changed app. Whoever can deploy the app
  could make it hand over the data, so only use a copy run by someone you trust, or [run your own](#run-your-own).
- **Clean-up.** Leaving deletes your data. So does 7 days without Discord access, or without a linked Switch.

To report a security problem, see [SECURITY.md](SECURITY.md).

## Run your own

1. Make a free [Cloudflare account](https://dash.cloudflare.com/sign-up).
2. In the [Discord Developer Portal](https://discord.com/developers/applications), click **New Application**. Then:
   - under **Discord Social SDK > Getting Started**, fill in the form. Without it, Discord won't allow setting a status.
   - under **OAuth2**, copy the **Client ID** and the **Client Secret**.
3. Download this repository. In its folder, run `npm ci`, then `npx wrangler login`.
4. Copy `.dev.vars.example` to `secrets.env` and fill it in. `DATA_KEY` encrypts what the app stores. Don't change it later, because
   nothing stored can be read without it.
5. Run `npx wrangler deploy --secrets-file secrets.env`, then delete the file. It prints your app's address. Put that in
   `wrangler.jsonc` as `APP_URL`, and run `npm run deploy`.

6. Back under **OAuth2** in Discord's portal, add a redirect: your app's address followed by `/auth/callback`.
7. Open your app's address, sign in with Discord, and follow the setup guide there.

After changing the code, `npm run deploy` puts the new version online. If other people use your copy, the license requires you
to offer them your version's code, so point the GitHub links in `src/client` to it.

### Who can use your copy

Anyone who opens its address, until every place is taken. `MAX_PEOPLE` in `wrangler.jsonc` sets how many there are. It's 30, which
leaves room on Cloudflare's free plan. For a copy of your own, sign in first and then set it to 1. People who already joined
keep their place when you lower it.

nxapi's [rules](https://github.com/samuelthomas2774/nxapi-znca-api/blob/docs/docs/public-api-terms.md) say apps that use its
data must be free and have no ads. If you change what the app stores or shows you, update the notice in `src/client/index.html` and
`src/client/privacy.html` too.

### Good to know

- Your Switch needs internet. Without it, Nintendo can't see what you're playing.
- Discord doesn't document the call used to set a status from a server (`headless-sessions`), so it could change without notice.
- Discord may show you as online while a game is showing, even if you're set to Invisible.

## Credits and license

What your Switch is playing comes from [nxapi](https://github.com/samuelthomas2774/nxapi), and this wouldn't
exist without it.

The code is under the [AGPL-3.0](LICENSE) license. Game names and pictures belong to their owners. This is a hobby project, not
made or approved by Nintendo, Discord or nxapi.
