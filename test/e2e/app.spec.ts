import { ZELDA } from '../support/fake-nxapi';
import { amy, authorizeAs, expect, olive, openSecondBrowser, signIn, test } from './fixtures';

const PRESENCE_ID = 'abcdef0123456789';
const PRESENCE_URL = `https://nxapi-presence.fancy.org.uk/api/presence/${PRESENCE_ID}`;

test('nobody can connect before saying they’ve read the notice', async ({ app, context, page }) => {
  await authorizeAs(context, app, olive);
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in with Discord' }).click();
  await expect(page.getByLabel('I’ve read this')).toBeFocused();
  expect(app.internet.discord.calls).toEqual([]);

  await page.getByLabel('I’ve read this').check();
  await page.getByRole('button', { name: 'Sign in with Discord' }).click();
  await expect(page.getByText('Connected to Discord as Olive')).toBeVisible();
});

test('linking a Switch shows its game to friends', async ({ app, page }) => {
  const console = app.internet.nxapi.addConsole(PRESENCE_ID, 'Link');
  await signIn(page, app, olive);
  await page.getByLabel('Presence URL').fill(PRESENCE_URL);
  await page.getByRole('button', { name: 'Link', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Linked to Link' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Nothing showing' })).toBeVisible();

  console.game = ZELDA;
  await app.runMinuteCheck();
  await page.reload();
  await expect(page.getByRole('heading', { name: ZELDA.name })).toBeVisible();
  expect(app.internet.discord.getShownNames(olive)).toEqual([ZELDA.name]);

  await page.getByRole('button', { name: 'Stop following' }).click();
  await expect(page.getByRole('heading', { name: 'Nothing showing' })).toBeVisible();
  expect(app.internet.discord.getShownNames(olive)).toEqual([]);
});

test('a wrong link is explained next to it', async ({ app, page }) => {
  await signIn(page, app, olive);
  await page.getByLabel('Presence URL').fill('hello');
  await page.getByRole('button', { name: 'Link', exact: true }).click();
  await expect(page.locator('#link-problem')).toContainText('doesn’t look like a presence URL');
});

test('a game can be found and picked by hand', async ({ app, page }) => {
  await signIn(page, app, olive);
  await page.getByRole('tab', { name: 'Pick a game' }).click();
  const panel = page.getByRole('tabpanel', { name: 'Pick a game' });
  await panel.getByLabel('Search for a game').fill('mario kart');
  await panel.getByRole('button', { name: 'Mario Kart World' }).click();
  await expect(page.getByRole('heading', { name: 'Mario Kart World' })).toBeVisible();
  await expect(panel.getByText('Recent')).toBeVisible();
  expect(app.internet.discord.getShownNames(olive)).toEqual(['Mario Kart World']);
});

test('a game’s name is never run as code', async ({ app, page }) => {
  const name = '<img src=x onerror="document.title=\'hacked\'">';
  app.internet.nxapi.addConsole(PRESENCE_ID, name).game = { ...ZELDA, name };
  await signIn(page, app, olive);
  await page.getByLabel('Presence URL').fill(PRESENCE_ID);
  await page.getByRole('button', { name: 'Link', exact: true }).click();
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  await expect(page).toHaveTitle(/Plippy/);
});

test('scripts can’t read the session', async ({ app, context, page }) => {
  await signIn(page, app, olive);
  await expect(page.getByText('Connected to Discord')).toBeVisible();
  expect(await page.evaluate(() => document.cookie)).toBe('');
  expect((await context.cookies()).map(({ name }) => name)).toEqual(['__Host-session']);
});

test('the tabs work with the keyboard', async ({ app, page }) => {
  await signIn(page, app, olive);
  await page.getByRole('tab', { name: 'Follow my Switch' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Pick a game' })).toBeFocused();
  await expect(page.getByRole('tabpanel', { name: 'Pick a game' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Follow my Switch' })).toBeFocused();
});

test('the owner can stop new people joining and remove someone', async ({ app, browser, page }) => {
  await signIn(page, app, olive);
  await expect(page.getByText('Connected to Discord as Olive')).toBeVisible();
  const amysPage = await openSecondBrowser(browser);
  await signIn(amysPage, app, amy);
  await expect(amysPage.getByText('Connected to Discord as Amy')).toBeVisible();
  await expect(amysPage.getByRole('tab', { name: 'People' })).toBeHidden();

  await page.getByRole('tab', { name: 'People' }).click();
  await expect(page.getByText('1 of 30 places used')).toBeVisible();
  await page.getByRole('button', { name: 'Stop new people joining' }).click();
  await expect(page.getByText('Nobody new can join.')).toBeVisible();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByText('Nobody has joined yet')).toBeVisible();

  await amysPage.reload();
  await signIn(amysPage, app, amy);
  await expect(amysPage.getByText('Plippy isn’t taking new people right now.')).toBeVisible();
});

test('erasing goes through only after a warning', async ({ app, page }) => {
  await signIn(page, app, olive);
  const erase = page.getByRole('button', { name: 'Disconnect and erase my data' });
  page.once('dialog', (dialog) => dialog.dismiss());
  await erase.click();
  await expect(page.getByText('Connected to Discord as Olive')).toBeVisible();

  page.once('dialog', (dialog) => dialog.accept());
  await erase.click();
  await expect(page.getByRole('button', { name: 'Sign in with Discord' })).toBeVisible();
  expect(app.internet.discord.hasGrant(olive)).toBe(false);
});

test('the page says when it can’t reach the app', async ({ app, context, page }) => {
  await page.clock.install();
  await signIn(page, app, olive);
  await expect(page.getByText('Connected to Discord as Olive')).toBeVisible();
  await context.setOffline(true);
  await page.clock.runFor(15_000);
  await expect(page.getByText('Can’t reach the app.')).toBeVisible();
  await context.setOffline(false);
  await page.clock.runFor(15_000);
  await expect(page.getByText('Can’t reach the app.')).toBeHidden();
});
