import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

import type { ApiErrorBody } from '../../shared/api';

/** An answer the client can act on. The message is shown to people as it is. */
export class ApiError extends Error {
  override name = 'ApiError';

  constructor(
    readonly status: ContentfulStatusCode,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Anything but an ApiError is a fault in the app, so its details are logged and not sent. */
export function handleError(error: unknown, c: Context): Response {
  if (error instanceof ApiError) return sendError(c, error);
  console.error('Request failed:', String(error));
  return sendError(c, new ApiError(500, 'internal', 'Something went wrong. Try again.'));
}

function sendError(c: Context, { status, code, message }: ApiError): Response {
  return c.json<ApiErrorBody>({ error: { code, message } }, status);
}
