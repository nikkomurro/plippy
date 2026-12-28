import { app } from './http/app';
import { checkEveryone } from './scheduled';

export { Members } from './members/members';
export { Watcher } from './watcher/watcher';

export default {
  fetch: app.fetch,
  /** Runs every minute; see `triggers` in wrangler.jsonc. */
  scheduled: (_controller, env) => checkEveryone(env),
} satisfies ExportedHandler<Env>;
