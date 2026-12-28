import { abortAllDurableObjects } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';

import type { ApiErrorBody } from '../../src/shared/api';
import { HOUR, MINUTE } from '../../src/shared/time';
import { CLASSICS, ZELDA } from '../support/fake-nxapi';
import {
  internet,
  olive,
  passTime,
  PRESENCE_URL,
  runMinuteCheck,
  signIn,
  signInWithSwitch,
  START,
  useFreshApp,
} from './harness';

const STATUS_PATH = '/users/@me/headless-sessions';
const PAPER_MARIO = { name: 'Paper Mario', image: null };

useFreshApp();

describe('linking a Switch', () => {
  it('shows the game with its art and its start time', async () => {
    const console = internet.nxapi.addConsole('abcdef0123456789', 'Link');
    console.game = ZELDA;
    console.startedAt = START - HOUR;
    const browser = await signIn(olive);

    const { body } = await browser.api('PUT', '/link', { url: `  ${PRESENCE_URL}  ` });

    expect(body).toMatchObject({ mode: 'auto', link: { account: 'Link', playing: ZELDA.name } });
    expect(internet.discord.getActivities(olive)).toEqual([
      expect.objectContaining({
        name: ZELDA.name,
        state: 'on Nintendo Switch 2',
        timestamps: { start: START - HOUR },
        assets: { large_image: ZELDA.imageUri, large_text: ZELDA.name },
      }),
    ]);
  });

  it('explains a link that isn’t a presence URL', async () => {
    const browser = await signIn(olive);
    const { status, body } = await browser.api<ApiErrorBody>('PUT', '/link', { url: 'hello' });
    expect(status).toBe(400);
    expect(body.error.message).toContain('doesn’t look like a presence URL');
  });

  it('explains a presence nxapi doesn’t know, and doesn’t save it', async () => {
    const browser = await signIn(olive);
    const answer = await browser.api<ApiErrorBody>('PUT', '/link', { url: PRESENCE_URL });
    expect(answer.status).toBe(422);
    expect(answer.body.error.message).toContain('no presence for that URL');
    expect((await browser.getState()).link).toBeNull();
  });

  it('can be undone, which clears the status', async () => {
    const { browser, console } = await signInWithSwitch(olive);
    console.game = ZELDA;
    await runMinuteCheck();
    const { body } = await browser.api('DELETE', '/link');
    expect(body).toMatchObject({ mode: 'off', link: null });
    expect(internet.discord.getShownNames(olive)).toEqual([]);
  });
});

describe('following a Switch', () => {
  it('changes the status in place when the game changes', async () => {
    const { console } = await signInWithSwitch(olive);
    console.game = ZELDA;
    await runMinuteCheck();
    console.game = CLASSICS;
    await runMinuteCheck();
    expect(internet.discord.getShownNames(olive)).toEqual([CLASSICS.name]);
    expect(internet.discord.countCalls(`${STATUS_PATH}/delete`)).toBe(0);
  });

  it('doesn’t bother Discord while nothing changes', async () => {
    const { console } = await signInWithSwitch(olive);
    console.game = ZELDA;
    await runMinuteCheck();
    const callsBefore = internet.discord.calls.length;
    await runMinuteCheck();
    await runMinuteCheck();
    expect(internet.discord.calls).toHaveLength(callsBefore);
  });

  it('clears the status on the HOME Menu, but keeps following', async () => {
    const { browser, console } = await signInWithSwitch(olive);
    console.game = ZELDA;
    await runMinuteCheck();
    console.game = null;
    await runMinuteCheck();
    expect(internet.discord.getShownNames(olive)).toEqual([]);
    expect((await browser.getState()).mode).toBe('auto');
  });

  it('ignores a report that’s hours old, as when a Switch lost its connection', async () => {
    const { console } = await signInWithSwitch(olive);
    console.game = ZELDA;
    console.updatedAt = START - 4 * HOUR;
    await runMinuteCheck();
    expect(internet.discord.getShownNames(olive)).toEqual([]);
  });

  it('explains when the Switch hides its status', async () => {
    const { browser, console } = await signInWithSwitch(olive);
    console.isHidden = true;
    await runMinuteCheck();
    expect((await browser.getState()).link?.problem).toContain('Online-Status Display');
  });

  it('can be stopped and started again', async () => {
    const { browser, console } = await signInWithSwitch(olive);
    console.game = ZELDA;
    await browser.api('POST', '/stop');
    await runMinuteCheck();
    expect(internet.discord.getShownNames(olive)).toEqual([]);
    await browser.api('POST', '/follow');
    expect(internet.discord.getShownNames(olive)).toEqual([ZELDA.name]);
  });

  it('carries on after the objects restart', async () => {
    const { browser, console } = await signInWithSwitch(olive);
    await abortAllDurableObjects();
    console.game = ZELDA;
    await runMinuteCheck();
    expect(internet.discord.getShownNames(olive)).toEqual([ZELDA.name]);
    expect((await browser.getState()).link?.account).toBe('olive-switch');
  });
});

describe('when nxapi has problems', () => {
  it('keeps the status through a short outage and clears it in a long one', async () => {
    const { browser, console } = await signInWithSwitch(olive);
    console.game = ZELDA;
    await runMinuteCheck();
    internet.nxapi.failure = () => new Response('Bad gateway', { status: 502 });

    passTime(MINUTE);
    await runMinuteCheck();
    expect(internet.discord.getShownNames(olive)).toEqual([ZELDA.name]);
    expect((await browser.getState()).link?.problem).toBe('nxapi answered HTTP 502.');

    passTime(5 * MINUTE);
    await runMinuteCheck();
    expect(internet.discord.getShownNames(olive)).toEqual([]);

    internet.nxapi.failure = null;
    await runMinuteCheck();
    expect(internet.discord.getShownNames(olive)).toEqual([ZELDA.name]);
    expect((await browser.getState()).link?.problem).toBe('');
  });

  it('waits as long as nxapi asks', async () => {
    await signInWithSwitch(olive);
    internet.nxapi.failure = () =>
      Response.json(
        { error_message: 'Slow down' },
        { status: 429, headers: { 'Retry-After': '120' } },
      );
    await runMinuteCheck();
    const callsBefore = internet.nxapi.calls.length;
    passTime(MINUTE);
    await runMinuteCheck();
    expect(internet.nxapi.calls).toHaveLength(callsBefore);
    passTime(MINUTE);
    await runMinuteCheck();
    expect(internet.nxapi.calls).toHaveLength(callsBefore + 1);
  });

  it('doesn’t follow a redirect', async () => {
    const browser = await signIn(olive);
    internet.nxapi.failure = () => Response.redirect('https://internal.example/', 302);
    const { status } = await browser.api('PUT', '/link', { url: PRESENCE_URL });
    expect(status).toBe(422);
  });
});

describe('picking a game by hand', () => {
  it('wins over the Switch for four hours, then goes back to it', async () => {
    const { browser, console } = await signInWithSwitch(olive);
    console.game = ZELDA;
    const { body } = await browser.api('PUT', '/game', PAPER_MARIO);
    expect(body).toMatchObject({ mode: 'manual', endsAt: START + 4 * HOUR });
    await runMinuteCheck();
    expect(internet.discord.getShownNames(olive)).toEqual([PAPER_MARIO.name]);

    passTime(4 * HOUR);
    await runMinuteCheck();
    expect(internet.discord.getShownNames(olive)).toEqual([ZELDA.name]);
  });

  it('works without a Switch, and then clears by itself', async () => {
    const browser = await signIn(olive);
    await browser.api('PUT', '/game', PAPER_MARIO);
    passTime(4 * HOUR);
    await runMinuteCheck();
    expect(internet.discord.getShownNames(olive)).toEqual([]);
    expect(await browser.getState()).toMatchObject({ mode: 'off', recentGames: [PAPER_MARIO] });
  });
});

describe('showing a different game', () => {
  it('lasts until the Switch changes game', async () => {
    const { browser, console } = await signInWithSwitch(olive);
    console.game = CLASSICS;
    await runMinuteCheck();
    await browser.api('PUT', '/label', PAPER_MARIO);
    await runMinuteCheck();
    expect(internet.discord.getShownNames(olive)).toEqual([PAPER_MARIO.name]);
    expect((await browser.getState()).link).toMatchObject({
      playing: CLASSICS.name,
      isRelabelled: true,
    });

    console.game = ZELDA;
    await runMinuteCheck();
    expect(internet.discord.getShownNames(olive)).toEqual([ZELDA.name]);
  });

  it('does nothing while the Switch isn’t followed', async () => {
    const browser = await signIn(olive);
    const { body } = await browser.api('PUT', '/label', PAPER_MARIO);
    expect(body).toMatchObject({ mode: 'off', showing: null, recentGames: [] });
  });

  it('can be undone', async () => {
    const { browser, console } = await signInWithSwitch(olive);
    console.game = CLASSICS;
    await runMinuteCheck();
    await browser.api('PUT', '/label', PAPER_MARIO);
    await browser.api('DELETE', '/label');
    expect(internet.discord.getShownNames(olive)).toEqual([CLASSICS.name]);
  });
});

describe('keeping Discord up to date', () => {
  it('posts the status anew before Discord drops it, without showing it twice', async () => {
    const { console } = await signInWithSwitch(olive);
    console.game = ZELDA;
    await runMinuteCheck();
    passTime(15 * MINUTE);
    await runMinuteCheck();
    expect(internet.discord.countCalls(STATUS_PATH)).toBe(2);
    expect(internet.discord.getShownNames(olive)).toEqual([ZELDA.name]);
  });

  it('posts again when Discord has lost the status', async () => {
    const { console } = await signInWithSwitch(olive);
    console.game = ZELDA;
    await runMinuteCheck();
    internet.discord.dropStatuses();
    console.game = CLASSICS;
    await runMinuteCheck();
    expect(internet.discord.getShownNames(olive)).toEqual([CLASSICS.name]);
  });

  it('explains an outage and catches up after it', async () => {
    const { browser, console } = await signInWithSwitch(olive);
    internet.discord.isDown = true;
    console.game = ZELDA;
    await runMinuteCheck();
    expect((await browser.getState()).discord).toEqual({
      isConnected: true,
      problem: 'Discord answered HTTP 503.',
    });
    internet.discord.isDown = false;
    await runMinuteCheck();
    expect(internet.discord.getShownNames(olive)).toEqual([ZELDA.name]);
    expect((await browser.getState()).discord.problem).toBe('');
  });

  it('renews its access, again and again', async () => {
    const { console } = await signInWithSwitch(olive);
    for (const game of [ZELDA, CLASSICS, ZELDA]) {
      internet.discord.invalidateAccess(olive);
      console.game = game;
      await runMinuteCheck();
      expect(internet.discord.getShownNames(olive)).toEqual([game.name]);
    }
  });

  it('notices when someone removes the app in Discord, and stops', async () => {
    const { browser, console } = await signInWithSwitch(olive);
    internet.discord.removeApp(olive);
    console.game = ZELDA;
    await runMinuteCheck();
    expect((await browser.getState()).discord).toEqual({
      isConnected: false,
      problem: 'Discord ended the sign-in. Sign in again.',
    });

    const callsBefore = internet.nxapi.calls.length;
    await runMinuteCheck();
    expect(internet.nxapi.calls).toHaveLength(callsBefore);

    await browser.signIn(olive);
    expect(internet.discord.getShownNames(olive)).toEqual([ZELDA.name]);
  });

  it('notices even when nothing is playing', async () => {
    internet.discord.tokenLifetime = 60;
    const { browser } = await signInWithSwitch(olive);
    internet.discord.removeApp(olive);
    passTime(2 * MINUTE);
    await runMinuteCheck();
    expect((await browser.getState()).discord.isConnected).toBe(false);
  });
});

describe('searching for a game', () => {
  it('puts Switch games first and leaves out phone games', async () => {
    const browser = await signIn(olive);
    const { body } = await browser.api<{ name: string }[]>('GET', '/games?q=mario%20kart');
    expect(body.map(({ name }) => name)).toEqual([
      'Mario Kart World',
      'Mario Kart 7',
      'Super Mario Odyssey',
    ]);
  });

  it('explains when the store is down', async () => {
    const browser = await signIn(olive);
    internet.isStoreDown = true;
    const { status, body } = await browser.api<ApiErrorBody>('GET', '/games?q=zelda');
    expect(status).toBe(502);
    expect(body.error.message).toBe('Nintendo’s store isn’t answering. Try again later.');
  });

  it('finds nothing for an empty search', async () => {
    const browser = await signIn(olive);
    expect((await browser.api<unknown[]>('GET', '/games?q=%20')).body).toEqual([]);
  });
});
