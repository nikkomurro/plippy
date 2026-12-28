# 6. No owner, and only a bridge

## Situation

The app had an owner with a page for managing people, and a second way to set a status: picking a game by hand. Both took more
code and more explaining than the one thing people come for: their Switch game on Discord.

## Decision

The app only connects a Switch to Discord.

- **Nobody is special.** Everyone gets the same page, and the same rules for keeping and deleting their data.
- **A setting limits how many people fit:** `MAX_PEOPLE` in `wrangler.jsonc`, 30 in total.
- **Games can't be picked by hand.** What stays is showing a different game for collections such as Nintendo Classics, because there
  the Switch can't tell which game is open. The choice is remembered, so it takes one visit and not one for every session.

## Why not something else

- **Hiding the owner's page** would leave its code, its special cases and the risk of someone taking the owner's place.
- **An invite list** is more to manage, not less.

## Consequences

- There's no place to take over, so the attack that decision 5 had to guard against is gone.
- Whoever runs the app can't remove one person. They can only lower the limit, which keeps new people out.
- Someone who plays on a console that nxapi can't see has no use for the app.
