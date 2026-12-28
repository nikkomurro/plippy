# 3. Poll nxapi and use Discord's headless sessions

## Situation

The app has to know what a Switch is playing and show it on Discord, with no PC on and without anyone's Nintendo password.

## Decision

**Reading:** ask nxapi once a minute. Nintendo shows a player's game only to their friends and has no public API for it. nxapi has
accounts that people add as a friend, and publishes what those see.

**Showing:** use the headless sessions of Discord's Social SDK. They set a status over plain HTTP, with permission the
person gives by signing in.

## Why not something else

- **Logging in to Nintendo** as the person would mean holding a token to their whole account.
- **nxapi's event stream** would be faster, but an open connection keeps an object running all day, and the free plan doesn't
  cover that for 30 people.
- **Discord's Rich Presence over IPC** needs the Discord app on a PC that's on.
- **A Discord user token** could do it too, but automating a user account breaks Discord's rules.

## Consequences

- A status is up to a minute late.
- Discord doesn't document this call, so it could change or go away. Everything about it is in
  [discord.ts](../../src/worker/integrations/discord.ts) and
  [status-publisher.ts](../../src/worker/watcher/status-publisher.ts).
- Discord drops these statuses after a while, so each one is posted anew every 15 minutes. The new one goes up before the old
  one ends, so the profile never goes blank.
- Without nxapi there's no app. Its rules apply: free, and no ads.
