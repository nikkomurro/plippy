# Architecture

Plippy reads what a Switch is playing from nxapi and shows it on Discord. It runs entirely on Cloudflare: one Worker, one
small object per person, and a timer. There's no server to look after and no database.

```mermaid
flowchart LR
  switch([Switch]) -- "friend presence" --> nxapi
  browser([Browser]) -- "pages and JSON API" --> worker
  timer([Every minute]) --> worker

  subgraph Cloudflare
    worker[Worker] --> members[(Members)]
    worker --> watcher[(Watcher, one per person)]
  end

  watcher -- "reads" --> nxapi
  watcher -- "sets the status" --> discord[Discord]
  worker -- "searches games" --> store[Nintendo's store]
```

## The parts

| Part                      | What it does                                                          |
| ------------------------- | --------------------------------------------------------------------- |
| `src/client`              | The pages, and the app in the browser. Plain TypeScript, no framework |
| `src/shared`              | The types of the JSON API, used by both sides                         |
| `src/worker/http`         | Routes, sessions, limits, input checks and error answers              |
| `src/worker/sign-in.ts`   | Turns Discord's answer into an account and a session                  |
| `src/worker/accounts.ts`  | Finds people's objects, and lets them join and leave                  |
| `src/worker/scheduled.ts` | The check that runs every minute                                      |
| `src/worker/watcher`      | Everything about one person: their data, and what to show             |
| `src/worker/members`      | Who uses the app, and whether there's room for more                   |
| `src/worker/integrations` | The only code that knows how Discord, nxapi and Nintendo's store talk |
| `src/worker/security`     | Encryption, session tokens and rate limit keys                        |

Calls go one way: `http` → `sign-in`, `accounts` → `watcher`, `members` → `integrations`, `security`.

### Inside a Watcher

`watcher.ts` is thin. It loads the person's record, lets one change at a time through, and saves the result. The work is in
modules that each do one thing:

- `presence.ts` decides what to show. Pure functions, so every rule is tested without faking anything.
- `status-publisher.ts` makes Discord match that decision, with as few requests as possible.
- `encrypted-store.ts` keeps the record, encrypted.
- `browser-sessions.ts` knows which browsers are signed in.
- `serial-queue.ts` runs changes one after another.

## What happens every minute

```mermaid
sequenceDiagram
  participant Timer
  participant Worker
  participant Members
  participant Watcher
  participant nxapi
  participant Discord

  Timer->>Worker: scheduled()
  Worker->>Members: list()
  par for each person
    Worker->>Watcher: check()
    Watcher->>nxapi: What is this Switch playing?
    nxapi-->>Watcher: A game, or nothing
    Note over Watcher: presence.ts decides what to show
    opt the status has to change, or is 15 minutes old
      Watcher->>Discord: Set or end the status
    end
    Watcher-->>Worker: Still in use?
  end
  Note over Worker: Removes people who stopped using the app
```

People are checked separately, so one person's failure doesn't touch anyone else.

## Signing in

```mermaid
sequenceDiagram
  participant Browser
  participant Worker
  participant Discord
  participant Members
  participant Watcher

  Browser->>Worker: GET /auth/sign-in
  Worker-->>Browser: To Discord, with a state cookie
  Browser->>Discord: Authorize
  Discord-->>Browser: Back, with a code
  Browser->>Worker: GET /auth/callback
  Note over Worker: The state has to match the cookie
  Worker->>Discord: Trade the code for tokens
  Worker->>Members: Is there a place?
  Worker->>Watcher: Keep the tokens, start a session
  Worker-->>Browser: Session cookie
```

If anything fails after the trade, the tokens are given back to Discord.

## State

A Watcher holds one record ([record.ts](../src/worker/watcher/record.ts)). What to show depends on its `link`:

| `link`                 | On Discord                                                                   |
| ---------------------- | ---------------------------------------------------------------------------- |
| `null`                 | Nothing, because no Switch is linked                                         |
| with `presence: null`  | Nothing, because it's paused                                                 |
| with a `presence`      | The game the Switch reports                                                  |
| and a `relabel` for it | The game chosen to show instead, whenever the Switch reports that collection |

The record has a version. A Watcher refuses to start on one it doesn't know, because guessing could lose someone's data.

## When something fails

| What fails                  | What happens                                                                               |
| --------------------------- | ------------------------------------------------------------------------------------------ |
| nxapi, briefly              | The status stays for 5 minutes, then clears. A `Retry-After` is respected                  |
| Discord, briefly            | The page says so, and the next check tries again                                           |
| Discord access has run out  | It's renewed, and the new tokens are saved before anything else                            |
| Discord access was removed  | Checks stop, the page asks to sign in again, and after a week the data is deleted          |
| The Switch loses connection | A report older than 2.5 hours no longer counts                                             |
| Stored data can't be read   | That object refuses every call. Starting empty would overwrite what the right key can read |

## Limits

- Cloudflare's free plan allows 100,000 object requests a day. One person's checks take 1,440, so 30 people use about
  half and leave room for the pages.
- The status can be up to a minute behind the Switch, plus however long nxapi takes to notice.
- Discord doesn't document the call that sets the status. [Decision 3](adr/0003-poll-nxapi-and-use-headless-sessions.md)
  explains why it's used anyway.

## Decisions

1. [One object per person](adr/0001-one-object-per-person.md)
2. [Encrypt with a key nobody can look up](adr/0002-encrypt-with-a-key-nobody-can-look-up.md)
3. [Poll nxapi and use Discord's headless sessions](adr/0003-poll-nxapi-and-use-headless-sessions.md)
4. [Hono and Zod on the server, no framework in the browser](adr/0004-small-stack.md)
5. [The first person to sign in owns the app](adr/0005-first-sign-in-owns-the-app.md), replaced by 6
6. [No owner, and only a bridge](adr/0006-no-owner-and-only-a-bridge.md)
