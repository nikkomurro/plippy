# 1. One object per person

## Situation

Every person has a few kilobytes of data that change together: Discord tokens, the linked Switch, and what's showing. The timer and
the person can both change them at the same moment. Discord replaces its refresh token on every use, so a lost write
signs the person out.

## Decision

Each person gets a [Durable Object](https://developers.cloudflare.com/durable-objects/), the `Watcher`. It's the only place that
reads or writes their data, and it makes one change at a time. A second kind, `Members`, exists once and only knows who joined.

## Why not something else

- **A shared database (D1)** would need locks or version checks around each call to Discord, and one mistake in a query could show
  one person's data to another.
- **Workers KV** can return old values for up to a minute. An old refresh token no longer works.

## Consequences

- There are no races within an account, and accounts can't leak into each other.
- Anything about all people at once means asking each object. Only the timer and the owner's erase do that.
- The app can only run on Cloudflare.
