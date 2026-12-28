import { Hono } from 'hono';

import { apiRoutes } from './api-routes';
import { authRoutes } from './auth-routes';
import { ApiError, handleError } from './errors';
import type { AppEnv } from './middleware';

/** Answers `/api` and `/auth`. Cloudflare serves the pages itself; see `assets` in wrangler.jsonc. */
export const app = new Hono<AppEnv>();

app.route('/api', apiRoutes);
app.route('/auth', authRoutes);
app.notFound((c) => handleError(new ApiError(404, 'not_found', 'Not found.'), c));
app.onError(handleError);
