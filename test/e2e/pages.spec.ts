import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { ZELDA } from '../support/fake-nxapi';
import { expect, olive, signIn, test } from './fixtures';

const PAGES = ['/', '/guide', '/privacy', '/no-such-page'];

async function expectAccessible(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html)])).toEqual([]);
}

async function expectToFit(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => {
    const { scrollWidth, clientWidth } = document.documentElement;
    return scrollWidth - clientWidth;
  });
  expect(overflow).toBeLessThanOrEqual(0);
}

for (const path of PAGES) {
  test.describe(`the page ${path}`, () => {
    test('can be used by everyone', async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expectAccessible(page);
    });

    test('fits a small phone', async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expectToFit(page);
    });

    test('has no dead links', async ({ page }) => {
      await page.goto(path);
      const links = await page
        .locator('a[href^="/"], link[href^="/"], img[src^="/"]')
        .evaluateAll((elements) =>
          elements.map((element) => element.getAttribute('href') ?? element.getAttribute('src')),
        );
      for (const link of new Set(links)) {
        // Signing in is a redirect to Discord, not a page.
        if (!link || link.startsWith('/auth/')) continue;
        expect([link, (await page.request.get(link)).status()]).toEqual([link, 200]);
      }
    });

    test('has a strict security policy', async ({ page }) => {
      const headers = (await page.goto(path))?.headers() ?? {};
      const policy = headers['content-security-policy'];
      expect(policy).toContain("default-src 'self'");
      expect(policy).toContain("frame-ancestors 'none'");
      expect(policy).not.toMatch(/unsafe/);
      expect(headers).toMatchObject({
        'referrer-policy': 'no-referrer',
        'x-content-type-options': 'nosniff',
      });
    });
  });
}

test('the app can be used by everyone, on a small phone too', async ({ app, page }) => {
  const presenceId = 'abcdef0123456789';
  app.internet.nxapi.addConsole(presenceId, 'Link').game = ZELDA;
  await page.setViewportSize({ width: 320, height: 640 });
  await signIn(page, app, olive);
  await expect(page.getByRole('heading', { name: 'Link your Switch' })).toBeVisible();
  await expectAccessible(page);
  await expectToFit(page);

  await page.getByLabel('Presence URL').fill(presenceId);
  await page.getByRole('button', { name: 'Link', exact: true }).click();
  await page.getByRole('button', { name: 'Show a different game' }).click();
  await page.getByLabel('Search for a game').fill('mario kart');
  await expect(page.getByRole('button', { name: 'Mario Kart World' })).toBeVisible();
  await expectAccessible(page);
  await expectToFit(page);
});
