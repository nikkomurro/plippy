/** Gives every test its own copy of the app, with a stand-in for every service it calls. */

import {
  expect,
  test as base,
  type Browser,
  type BrowserContext,
  type Page,
} from '@playwright/test';
import { createTestHarness } from 'wrangler';

import { SECRETS } from '../support/credentials';
import { createUser, type FakeUser } from '../support/fake-discord';
import { FakeInternet } from '../support/fake-internet';

export const olive = createUser(1, 'Olive');
export const amy = createUser(2, 'Amy');

interface App {
  url: string;
  internet: FakeInternet;
  /** What Cloudflare does every minute. */
  runMinuteCheck: () => Promise<void>;
}

export const test = base.extend<{ app: App; problems: string[] }>({
  // Playwright needs to see that this fixture depends on no others.
  // eslint-disable-next-line no-empty-pattern
  app: async ({}, use) => {
    const internet = new FakeInternet();
    // The harness sends the Worker's requests through this function.
    const realFetch = globalThis.fetch;
    globalThis.fetch = internet.fetch;
    const server = createTestHarness({
      workers: [
        { configPath: 'wrangler.jsonc', prebuiltWorkerDir: 'dist/worker', secrets: SECRETS },
      ],
    });
    const { url } = await server.listen();
    await use({
      url: url.origin,
      internet,
      runMinuteCheck: async () => {
        await server.getWorker().scheduled({ cron: '* * * * *' });
      },
    });
    await server.close();
    globalThis.fetch = realFetch;
    expect(internet.strays).toEqual([]);
  },
  baseURL: ({ app }, use) => use(app.url),
  /** What the browser complained about, such as a script that the security policy blocked. */
  problems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(error.message));
      page.on('console', (message) => {
        const isFailedRequest = message.text().startsWith('Failed to load resource');
        if (message.type() === 'error' && !isFailedRequest) problems.push(message.text());
      });
      await use(problems);
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

/**
 * Skips Discord's page, as if `user` clicked Authorize there. Playwright can't intercept where a
 * redirect leads, so this changes the redirect itself.
 */
export async function authorizeAs(
  context: BrowserContext,
  app: App,
  user: FakeUser,
): Promise<void> {
  await context.route('**/auth/sign-in*', async (route) => {
    const response = await route.fetch({ maxRedirects: 0 });
    const headers = response.headers();
    const location = app.internet.discord.authorize(headers['location'] ?? '', user);
    await route.fulfill({ response, headers: { ...headers, location } });
  });
}

export async function signIn(page: Page, app: App, user: FakeUser): Promise<void> {
  await authorizeAs(page.context(), app, user);
  await page.goto(`${app.url}/#connect`);
  await page.getByLabel('I’ve read this').check();
  await page.getByRole('button', { name: 'Sign in with Discord' }).click();
}

/** Another person, on their own device. */
export async function openSecondBrowser(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  return context.newPage();
}

export { expect };
