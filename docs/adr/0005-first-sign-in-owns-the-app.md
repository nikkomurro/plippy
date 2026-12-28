# 5. The first person to sign in owns the app

**Replaced by [decision 6](0006-no-owner-and-only-a-bridge.md).**

## Situation

Someone has to be able to close the app to new people and remove members. Anyone should be able to run their own copy, with as
little setup as possible.

## Decision

The first person to sign in becomes the owner. After that, the place stays theirs, even if they erase everything: the app remembers
an ID made from their Discord ID that can't be turned back.

## Why not something else

- **The owner's Discord ID as a setting** is safer, but it's one more thing to find and get wrong during setup.
- **A setup password** is one more secret to keep.

## Consequences

- Between the first deploy and the first sign-in, a stranger could take the place. The README says to sign in right away.
- If the owner's data can't be read, nobody can sign in, rather than the next person becoming the owner.
