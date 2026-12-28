# 2. Encrypt with a key nobody can look up

## Situation

The app works while people are away, so it has to keep their Discord tokens and presence URLs. Whoever runs it can open the
storage in Cloudflare's dashboard, and shouldn't be able to read any of that.

## Decision

Each person's record is encrypted with AES-256-GCM before it's stored. The key is a Cloudflare secret: the Worker can use it,
but nobody can read it back, not even the owner of the account. The object's ID is part of the encryption, so a record can't be
moved to another person.

The list of who uses the app holds only the IDs of their objects, which can't be turned back into Discord IDs.

## Why not something else

- **Cloudflare's own encryption at rest** protects against stolen disks, not against someone with the account.
- **A key that only the person has** would be real end-to-end encryption. But then nothing could update the status while their
  browser is closed, which is the point of the app.

## Consequences

- Looking through the storage shows nothing about anyone.
- It isn't protection from a changed app. The page says that before people connect, instead of promising too much.
- Losing the key means losing the data. People would have to connect again.
