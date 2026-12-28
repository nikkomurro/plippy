# Plippy

**Your Switch game, seamlessly on Discord. No Nintendo login, no PC.**

Shows the Nintendo Switch game you're playing as your Discord status. Works with Switch 2 and Switch.

**[Open the app](https://app.plippy.workers.dev)** ·
[Setup guide](https://app.plippy.workers.dev/guide) ·
[What it stores](https://app.plippy.workers.dev/privacy)

<img src="public/guide.webp" alt="The app showing The Legend of Zelda: Ocarina of Time with a running timer, linked to a Switch." width="400">

- **Follows your Switch:** your status changes by itself when you start or close a game.
- **Pick a game:** or choose one by hand from Nintendo's store.
- **Nintendo Classics:** show the game you're really playing, where the Switch only reports the collection.

## How it works

Nintendo only shows what you're playing to your Switch friends. [nxapi](https://github.com/samuelthomas2774/nxapi), a community
project, has bots that can be that friend, and puts what they see at a web address: your presence URL. This app checks that
address once a minute and sets your Discord status. It runs on Cloudflare Workers.

## Privacy and security

- **No Nintendo login.** You add nxapi's bot as a friend. Neither nxapi nor this app asks for your Nintendo password. nxapi does
  make your presence public to anyone who has its URL.
- **Encrypted storage.** The app has to keep each person's Discord permission, presence URL and games, or it couldn't update their
  status while they're away. That's encrypted with AES-256-GCM. The person running the app only sees when people joined.
- **The limit of that.** It protects people from a look through the storage, not from a changed app. Whoever can deploy the app
  could make it hand over the data, so only use a copy run by someone you trust, or [run your own](#run-your-own).
- **Clean-up.** Leaving deletes your data. So does 7 days without Discord access, or without setting anything up.

To report a security problem, see [SECURITY.md](SECURITY.md).

## Run your own

1. Make a free [Cloudflare account](https://dash.cloudflare.com/sign-up).
2. In the [Discord Developer Portal](https://discord.com/developers/applications), click **New Application**. Then:
   - under **Discord Social SDK > Getting Started**, fill in the form. Without it, Discord won't allow setting a status.
   - under **OAuth2**, copy the **Client ID** and the **Client Secret**.
3. Download this repository. In its folder, run `npm install`, then `npx wrangler login`.
4. Make a random key with `node -p "crypto.randomBytes(32).toString('base64')"`. Put it in a file named `secrets.env` with the two
   values from Discord, run `npx wrangler deploy --secrets-file secrets.env`, then delete the file. It prints your app's address.

       DISCORD_CLIENT_ID=...
       DISCORD_CLIENT_SECRET=...
       DATA_KEY=...

   `DATA_KEY` encrypts what the app stores. Don't change it later, because nothing stored can be read without it.

5. Back under **OAuth2** in Discord's portal, add a redirect: your app's address followed by `/auth/callback`.
6. Open your app's address right away, sign in with Discord, and follow the setup guide there. The first person to sign in
   owns the app.

After changing the code, `npm run deploy` puts the new version online. If other people use your copy, the license requires you
to offer them your version's code, so point the GitHub links in `public/` to it.

### Let others use it

Anyone who opens your app's address can join: they sign in with their own Discord and paste their own nxapi presence URL, and
don't need Cloudflare or a Discord application. Up to 30 people fit, which leaves room on Cloudflare's free plan. In the
**People** tab you can copy the address, stop new people joining, and remove people.

nxapi's [rules](https://github.com/samuelthomas2774/nxapi-znca-api/blob/docs/docs/public-api-terms.md) say apps that use its
data must be free and have no ads. If you change what the app stores or shows you, update the notice in `public/index.html` and
`public/privacy.html` too.

### Good to know

- Your Switch needs internet. Without it, Nintendo can't see what you're playing.
- Discord doesn't document the call used to set a status from a server (`headless-sessions`), so it could change without notice.
- Discord may show you as online while a game is showing, even if you're set to Invisible.
- **Disconnect and erase my data** deletes your data. For you as the owner, it also removes everyone who joined
  and stops new people joining. The app stays yours if you sign in again.

## Files

| | |
|---|---|
| `worker.mjs` | Answers the web page and starts the check every minute |
| `watcher.mjs` | One per person: stores their data, reads their Switch and sets their Discord status |
| `encrypt.mjs` | Encrypts what's stored, and signs session cookies |
| `members.mjs` | Whether new people can join, and who has |
| `discord.mjs` | Discord's sign-in and requests |
| `nintendo.mjs` | Game search, and reading what a Switch is playing |
| `activity.mjs` | Turns a game into a Discord status |
| `public/` | The web page, the setup guide and the privacy page |
| `wrangler.jsonc` | Cloudflare's settings |

## Credits and license

What your Switch is playing comes from [nxapi](https://github.com/samuelthomas2774/nxapi), and this wouldn't
exist without it.

The code is under the [AGPL-3.0](LICENSE) license. The headings use the [Gabarito](https://github.com/naipefoundry/gabarito) font, under
the [Open Font License](public/gabarito-license.txt). Game names and pictures belong to their owners. This is a hobby project, not
made or approved by Nintendo, Discord or nxapi.
