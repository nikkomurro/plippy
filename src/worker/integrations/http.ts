/** Identifies the app to nxapi and to Nintendo's store. */
export const USER_AGENT = 'plippy/1.0';

export const isTimeout = (error: unknown): boolean =>
  error instanceof Error && error.name === 'TimeoutError';

/** The body as JSON, or null when it's something else, such as an HTML error page. */
export const readJson = (response: Response): Promise<unknown> => response.json().catch(() => null);

/** Turns the scheme-less addresses in Nintendo's data into HTTPS ones, and drops anything else. */
export function toHttpsUrl(value: string | null | undefined): string | null {
  const url = value?.startsWith('//') ? `https:${value}` : value;
  return url?.startsWith('https://') ? url : null;
}
