/** The parts of a status that tests look at. */
export interface FakeActivity {
  application_id: string;
  name: string;
  assets?: { large_image: string };
}

export interface FakeUser {
  id: string;
  username: string;
  global_name: string | null;
}

export const createUser = (id: number, name: string): FakeUser => ({
  id: String(id),
  username: name.toLowerCase(),
  global_name: name,
});

interface Grant {
  user: FakeUser;
  access: string;
  refresh: string;
}

interface StatusRequest {
  activities: [FakeActivity];
  token?: string;
}

interface Status {
  token: string;
  user: FakeUser;
  activity: FakeActivity;
}

const API_PREFIX = '/api/v10';
const WEEK_IN_SECONDS = 604_800;

/** Stands in for Discord: its sign-in, its tokens and its headless sessions. */
export class FakeDiscord {
  /** Every API path that was called, oldest first. */
  readonly calls: string[] = [];
  isDown = false;
  tokenLifetime = WEEK_IN_SECONDS;

  readonly #credentials: { clientId: string; clientSecret: string };
  readonly #codes = new Map<string, FakeUser>();
  #grants: Grant[] = [];
  #statuses: Status[] = [];
  #serial = 0;

  constructor(credentials: { clientId: string; clientSecret: string }) {
    this.#credentials = credentials;
  }

  /** What Discord's page does when someone clicks Authorize. Returns where it sends them. */
  authorize(authorizeUrl: string, user: FakeUser): string {
    const { searchParams } = new URL(authorizeUrl);
    const redirectUri = searchParams.get('redirect_uri');
    const isValid =
      searchParams.get('client_id') === this.#credentials.clientId &&
      searchParams.get('scope') === 'identify openid sdk.social_layer_presence' &&
      redirectUri?.endsWith('/auth/callback');
    if (!redirectUri || !isValid) throw new Error(`Discord would refuse ${authorizeUrl}`);

    const code = this.#next('code');
    this.#codes.set(code, user);
    const url = new URL(redirectUri);
    url.searchParams.set('code', code);
    url.searchParams.set('state', searchParams.get('state') ?? '');
    return url.href;
  }

  /** What someone's friends see on their profile. */
  getActivities(user: FakeUser): FakeActivity[] {
    return this.#statuses.filter((status) => status.user.id === user.id).map((s) => s.activity);
  }

  getShownNames(user: FakeUser): string[] {
    return this.getActivities(user).map(({ name }) => name);
  }

  /** What happens when Discord loses its headless sessions. */
  dropStatuses(): void {
    this.#statuses = [];
  }

  /** What happens when someone removes the app under Authorized Apps. */
  removeApp(user: FakeUser): void {
    this.#grants = this.#grants.filter((grant) => grant.user.id !== user.id);
    this.#statuses = this.#statuses.filter((status) => status.user.id !== user.id);
  }

  /** Makes Discord turn down the current access token, though the refresh token still works. */
  invalidateAccess(user: FakeUser): void {
    for (const grant of this.#grants) {
      if (grant.user.id === user.id) grant.access = this.#next('unknown');
    }
  }

  hasGrant(user: FakeUser): boolean {
    return this.#grants.some((grant) => grant.user.id === user.id);
  }

  countCalls(path: string): number {
    return this.calls.filter((call) => call === path).length;
  }

  async handle(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname.replace(API_PREFIX, '');
    this.calls.push(path);
    if (this.isDown) return Response.json({ message: 'down' }, { status: 503 });
    if (!/^DiscordBot \(https:\/\/.+, .+\)$/.test(request.headers.get('User-Agent') ?? '')) {
      return Response.json({ message: 'Discord requires a User-Agent' }, { status: 400 });
    }
    if (path.startsWith('/oauth2/')) {
      return this.#handleOAuth(path, new URLSearchParams(await request.text()));
    }

    const access = request.headers.get('Authorization')?.replace('Bearer ', '');
    const grant = this.#grants.find((candidate) => candidate.access === access);
    if (!grant) return Response.json({ message: '401: Unauthorized' }, { status: 401 });
    if (path === '/users/@me') return Response.json(grant.user);
    if (path === '/users/@me/headless-sessions') return this.#setStatus(grant.user, request);
    if (path === '/users/@me/headless-sessions/delete') return this.#endStatus(request);
    return Response.json({ message: '404: Not Found' }, { status: 404 });
  }

  #handleOAuth(path: string, form: URLSearchParams): Response {
    const { clientId, clientSecret } = this.#credentials;
    if (form.get('client_id') !== clientId || form.get('client_secret') !== clientSecret) {
      return Response.json({ error: 'invalid_client' }, { status: 401 });
    }
    if (path === '/oauth2/token/revoke') {
      const revoked = this.#grants.find(({ refresh }) => refresh === form.get('token'));
      // Discord also ends every other token this person gave the app.
      this.#grants = this.#grants.filter(({ user }) => user.id !== revoked?.user.id);
      return Response.json({});
    }
    const user = this.#redeem(form);
    return user
      ? Response.json(this.#grant(user))
      : Response.json({ error: 'invalid_grant' }, { status: 400 });
  }

  /** Codes and refresh tokens work once. */
  #redeem(form: URLSearchParams): FakeUser | undefined {
    if (form.get('grant_type') === 'authorization_code') {
      const code = form.get('code') ?? '';
      const user = this.#codes.get(code);
      this.#codes.delete(code);
      return user;
    }
    const used = this.#grants.find(({ refresh }) => refresh === form.get('refresh_token'));
    this.#grants = this.#grants.filter((grant) => grant !== used);
    return used?.user;
  }

  #grant(user: FakeUser): object {
    const grant = { user, access: this.#next('access'), refresh: this.#next('refresh') };
    this.#grants.push(grant);
    return {
      access_token: grant.access,
      refresh_token: grant.refresh,
      expires_in: this.tokenLifetime,
    };
  }

  async #setStatus(user: FakeUser, request: Request): Promise<Response> {
    const body: StatusRequest = await request.json();
    const [activity] = body.activities;
    if (activity.application_id !== this.#credentials.clientId || activity.name.length < 2) {
      return Response.json({ message: 'Invalid Form Body' }, { status: 400 });
    }
    if (body.token === undefined) {
      const token = this.#next('status');
      this.#statuses.push({ token, user, activity });
      return Response.json({ token });
    }
    const status = this.#statuses.find(({ token }) => token === body.token);
    if (!status) return Response.json({ message: 'Unknown Session' }, { status: 404 });
    status.activity = activity;
    return Response.json({ token: status.token });
  }

  async #endStatus(request: Request): Promise<Response> {
    const { token }: { token: string } = await request.json();
    const count = this.#statuses.length;
    this.#statuses = this.#statuses.filter((status) => status.token !== token);
    return Response.json({}, { status: this.#statuses.length < count ? 200 : 404 });
  }

  /** Recognisable, so tests can look for tokens in places they don't belong. */
  #next(kind: string): string {
    return `fake-${kind}-${String(++this.#serial)}`;
  }
}
