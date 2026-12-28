import type { Page } from '@playwright/test';

import { CLASSICS, ZELDA } from '../support/fake-nxapi';
import { expect, olive, signIn, test } from './fixtures';

const PRESENCE_ID = 'abcdef0123456789';
const PRESENCE_URL = `https://nxapi-presence.fancy.org.uk/api/presence/${PRESENCE_ID}`;

async function linkSwitch(page: Page): Promise<void> {
  await page.getByLabel('Presence URL').fill(PRESENCE_URL);
  await page.getByRole('button', { name: 'Link', exact: true }).click();
}

test('the notice comes before the button to sign in', async ({ app, page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Before you sign in' })).toBeInViewport();
  const notice = page.locator('#connect ul');
  await expect(notice).toContainText('It stores your Discord name');
  await expect(notice).toContainText('Only sign in if you trust them.');
  await expect(page.locator('#connect ul ~ a')).toHaveText('Sign in with Discord');
  expect(app.internet.discord.calls).toEqual([]);
});

test('linking a Switch shows its game to friends', async ({ app, page }) => {
  const console = app.internet.nxapi.addConsole(PRESENCE_ID, 'Link');
  await signIn(page, app, olive);
  await linkSwitch(page);
  await expect(page.getByRole('heading', { name: 'Link’s Switch' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ready when you are' })).toBeVisible();

  console.game = ZELDA;
  await app.runMinuteCheck();
  await page.reload();
  const discord = page.getByRole('region', { name: 'Your Discord' });
  await expect(discord.getByText(ZELDA.name)).toBeVisible();
  expect(app.internet.discord.getShownNames(olive)).toEqual([ZELDA.name]);

  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  await expect(discord.getByText('Not playing anything')).toBeVisible();
  expect(app.internet.discord.getShownNames(olive)).toEqual([]);

  await page.getByRole('button', { name: 'Resume' }).click();
  await expect(discord.getByText(ZELDA.name)).toBeVisible();
});

test('a wrong link is explained next to it', async ({ app, page }) => {
  await signIn(page, app, olive);
  await page.getByLabel('Presence URL').fill('hello');
  await page.getByRole('button', { name: 'Link', exact: true }).click();
  await expect(page.locator('#link-problem')).toContainText('doesn’t look like a presence URL');
});

test('a collection can show the game that’s open in it', async ({ app, page }) => {
  app.internet.nxapi.addConsole(PRESENCE_ID, 'Link').game = CLASSICS;
  await signIn(page, app, olive);
  await linkSwitch(page);
  await page.getByRole('button', { name: 'Show a different game' }).click();
  await page.getByLabel('Search for a game').fill('mario kart');
  await page.getByRole('button', { name: 'Mario Kart World' }).click();
  await expect(page.getByLabel('Search for a game')).toBeHidden();
  await expect(page.getByRole('region', { name: 'Link’s Switch' })).toContainText(CLASSICS.name);
  await expect(page.getByRole('region', { name: 'Your Discord' })).toContainText('Mario Kart');
  expect(app.internet.discord.getShownNames(olive)).toEqual(['Mario Kart World']);

  await page.getByRole('button', { name: 'Show a different game' }).click();
  await page.getByRole('button', { name: `Go back to “${CLASSICS.name}”` }).click();
  await expect(page.getByRole('region', { name: 'Your Discord' })).toContainText(CLASSICS.name);
});

test('a game’s name is never run as code', async ({ app, page }) => {
  const name = '<img src=x onerror="document.title=\'hacked\'">';
  app.internet.nxapi.addConsole(PRESENCE_ID, name).game = { ...ZELDA, name };
  await signIn(page, app, olive);
  await linkSwitch(page);
  await expect(page.getByRole('region', { name: 'Your Discord' })).toContainText(name);
  await expect(page).toHaveTitle(/Plippy/);
});

test('scripts can’t read the session', async ({ app, context, page }) => {
  await signIn(page, app, olive);
  await expect(page.getByRole('heading', { name: 'Your Discord' })).toBeVisible();
  expect(await page.evaluate(() => document.cookie)).toBe('');
  expect((await context.cookies()).map(({ name }) => name)).toEqual(['__Host-session']);
});

test('someone who removed Plippy in Discord can sign in again', async ({ app, page }) => {
  app.internet.nxapi.addConsole(PRESENCE_ID, 'Link').game = ZELDA;
  await signIn(page, app, olive);
  await linkSwitch(page);
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  app.internet.discord.removeApp(olive);
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in to Discord again' })).toBeVisible();
  await page.getByRole('link', { name: 'Sign in with Discord' }).click();
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
});

test('erasing goes through only after a warning', async ({ app, page }) => {
  await signIn(page, app, olive);
  const erase = page.getByRole('button', { name: 'Disconnect and erase my data' });
  page.once('dialog', (dialog) => dialog.dismiss());
  await erase.click();
  await expect(page.getByRole('heading', { name: 'Your Discord' })).toBeVisible();

  page.once('dialog', (dialog) => dialog.accept());
  await erase.click();
  await expect(page.getByRole('heading', { name: 'Before you sign in' })).toBeVisible();
  expect(app.internet.discord.hasGrant(olive)).toBe(false);
});

test('the page says when it can’t reach the app', async ({ app, context, page }) => {
  await page.clock.install();
  await signIn(page, app, olive);
  await expect(page.getByRole('heading', { name: 'Your Discord' })).toBeVisible();
  await context.setOffline(true);
  await page.clock.runFor(15_000);
  await expect(page.getByText('Can’t reach Plippy.')).toBeVisible();
  await context.setOffline(false);
  await page.clock.runFor(15_000);
  await expect(page.getByText('Can’t reach Plippy.')).toBeHidden();
});
