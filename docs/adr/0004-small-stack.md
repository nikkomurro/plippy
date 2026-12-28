# 4. Hono and Zod on the server, no framework in the browser

## Situation

The first version had no dependencies. Its hand-written routing, cookie parsing and input checks worked, but every reader had to verify
them, and mistakes there are security problems.

## Decision

- **Server:** [Hono](https://hono.dev) for routing, cookies and the body limit, and [Zod](https://zod.dev) for checking input.
- **Browser:** plain TypeScript. One store holds the state, and each view draws its part of the page from it.
- **Both:** strict TypeScript, with the API's types shared.

## Why not something else

- **React or similar** would be bigger than the whole app, for three tabs and one state object.
- **Hono's typed client** would replace the shared types, but it ties the browser's code to the server's.

## Consequences

- The parts where mistakes hurt most are maintained by many people.
- The app's JavaScript is about 5 kB compressed.
- If the page grows much beyond this, a framework becomes the better choice.
