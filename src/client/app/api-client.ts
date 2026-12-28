import type { AccountState, ApiErrorBody, FoundGame, Game } from '../../shared/api';

/** The server turned a request down. The message is meant to be shown. */
export class ApiRequestError extends Error {
  override name = 'ApiRequestError';

  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const api = {
  getState: (): Promise<AccountState> => request('GET', '/state'),
  link: (url: string): Promise<AccountState> => request('PUT', '/link', { url }),
  unlink: (): Promise<AccountState> => request('DELETE', '/link'),
  pause: (): Promise<AccountState> => request('POST', '/pause'),
  resume: (): Promise<AccountState> => request('POST', '/resume'),
  relabel: (game: Game): Promise<AccountState> => request('PUT', '/label', game),
  undoRelabel: (): Promise<AccountState> => request('DELETE', '/label'),
  signOut: (): Promise<void> => request('DELETE', '/session'),
  eraseAccount: (): Promise<void> => request('DELETE', '/account'),

  searchGames: (query: string): Promise<FoundGame[]> =>
    request('GET', `/games?q=${encodeURIComponent(query)}`),
};

/** `T` is trusted, because the types in shared/api.ts bind both this client and the server. */
async function request<T>(method: string, path: string, body?: object): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    ...(body && {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
  if (!response.ok) throw await toError(response);
  return (response.status === 204 ? undefined : await response.json()) as T;
}

async function toError(response: Response): Promise<ApiRequestError> {
  const body = (await response.json().catch(() => null)) as ApiErrorBody | null;
  return new ApiRequestError(response.status, body?.error.message ?? 'Something went wrong.');
}
