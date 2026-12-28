# Security

What Plippy protects, from whom, and where that ends. To report a problem, see [SECURITY.md](../SECURITY.md).

## What's worth protecting

- **Discord tokens.** They allow setting someone's status, and reading their name and friends list.
- **Presence URLs.** Anyone who has one can see when that person plays, and what.
- **Accounts.** Nobody else should be able to change what someone shows.
- **The owner's place.** The owner can remove people and close the app.
- **The free plan.** Using it up would stop everyone's status.

## Threats and defences

Each row has tests, most of them in [security.test.ts](../test/integration/security.test.ts).

| Threat                                             | Defence                                                                                                                                                 |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Making up a session                                | The cookie is signed with HMAC-SHA-256. The signature is checked before anything is looked up, and the Watcher has to know the secret's hash            |
| Stealing a session with a script                   | `HttpOnly` cookie. The Content Security Policy allows no inline scripts and none from elsewhere. Text goes into the page as text, never as HTML         |
| Another site acting for someone (CSRF)             | Changes need the app's own `Origin`, and their data has to be JSON. Cookies are `SameSite=Lax`, and no `GET` changes anything                           |
| Signing someone in to another account              | OAuth `state`, tied to the browser with a cookie                                                                                                        |
| Making the app call another address (SSRF)         | Only the 16-digit ID is taken from a presence URL. Redirects aren't followed                                                                            |
| Showing a tracking picture on someone's profile    | Only pictures from Nintendo's servers are accepted                                                                                                      |
| Reading another member's data                      | Each person has their own object, and its ID comes from the signed cookie, never from the request                                                       |
| Taking over an empty or unreadable owner's account | Only one person can claim it, even at the same moment. After erasing, it stays reserved. If its data can't be read, it refuses everyone                 |
| Reading or swapping stored data                    | AES-256-GCM, with the object's ID as additional data, so a value only decrypts where it belongs                                                         |
| Using a leaked copy of the storage to sign in      | Only hashes of session secrets are stored                                                                                                               |
| Flooding                                           | 20 sign-ins a minute per network, 100 requests a minute per account, 5 kB per request. Made-up sessions are turned away without touching storage        |
| Learning from error messages                       | Unexpected errors are logged, and answered with "Something went wrong"                                                                                  |
| Framing the page                                   | `frame-ancestors 'none'`                                                                                                                                |
| A malicious dependency                             | Two at runtime. The lockfile pins every version, CI audits them on every push and every week, and GitHub Actions are pinned to commits with read access |

## Keys

There's one secret, `DATA_KEY`: 32 random bytes, kept as a Cloudflare secret. It encrypts stored data directly. The key that
signs sessions is derived from it with HKDF, because one key shouldn't do two jobs.

Changing `DATA_KEY` makes everything stored unreadable and signs everyone out. There's no key rotation. If the key ever leaked, the
right answer would be to erase everything and let people connect again.

## Where it ends

- **The person who deploys the app has the last word.** They can't look up the key, but they could deploy a version that hands
  over the data. The page says so before anyone connects.
- **The presence URL is public by design.** nxapi shows it to anyone who has it.
- **Discord's permission is wider than what's used.** Setting a status needs a scope that also covers the friends list. No code
  reads it.
- **Cloudflare, Discord and nxapi are trusted** to do what they say.
- **Cloudflare can keep recovery copies** of the encrypted storage for up to 30 days after it's deleted.
