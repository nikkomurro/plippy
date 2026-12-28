# Contributing

For anything bigger than a fix, open an issue first, so no work goes to waste.

## Set up

You need Node 22.19 or newer.

```sh
npm ci
npm run check             # formatting, lint, types and tests: run this before you push
npx playwright install chromium
npm run test:e2e          # browser tests
```

None of that needs a Discord or Cloudflare account. The tests bring stand-ins for every service the app calls.

To use the app itself on your computer:

1. Copy `.dev.vars.example` to `.dev.vars` and fill it in.
2. In the Discord Developer Portal, add the redirect `http://localhost:8787/auth/callback`.
3. Run `npm run dev` and open <http://localhost:8787>.
4. The check that runs every minute doesn't run by itself here. Start one by opening
   <http://localhost:8787/cdn-cgi/handler/scheduled>.

## Where things go

[docs/architecture.md](docs/architecture.md) explains the parts. The rules between them:

- `src/client` and `src/worker` share only `src/shared`. ESLint enforces this.
- `src/worker/http` turns requests into calls and results into responses. It makes no decisions about statuses.
- `src/worker/watcher/presence.ts` decides what to show. It's pure: no requests, no storage, and no clock. ESLint
  enforces this too.
- Only `src/worker/integrations` knows what other services' answers look like.

## Code

- **Names say what things are.** Functions start with a verb, booleans with `is` or `has`. No abbreviations.
- **Comments say why**, not what. If the code needs a comment to say what it does, rename or split it.
- **Trust nothing from outside.** Every request body and every answer from another service goes through a Zod schema.
- **Expected failures have their own error class** with a message for people. Everything else is a bug: it's logged
  and answered with a plain 500.
- **No `any`, and no `as`** except where a type can't be proven. Say why there.
- **Durable Objects keep their methods `#private`** unless the Worker calls them. Everything else on the class can be
  called from outside.
- **A new dependency needs a reason.** There are two at runtime: Hono and Zod.
- Prettier decides on formatting.

## Tests

| Folder             | Runs in              | For                                                     |
| ------------------ | -------------------- | ------------------------------------------------------- |
| `test/unit`        | Cloudflare's runtime | One module, with every rule and edge case               |
| `test/integration` | Cloudflare's runtime | The real Worker, objects and storage, through its API   |
| `test/e2e`         | A browser            | What people do on the page, accessibility and the pages |

Test what someone would notice, not how the code does it. A fixed bug gets a test that failed before. A fixed
vulnerability gets one in `test/integration/security.test.ts`.

## Text on the pages

Short, direct, and in plain English. If you change what the app stores, shows or sends, change the notice in
`src/client/index.html` and `src/client/privacy.html` in the same commit.

## Commits

One change per commit. Start with a verb: "Add", "Fix", "Remove". Say why in the body when it isn't obvious.
