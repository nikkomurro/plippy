/** The app's wording for things that depend on the state or the clock. */

import type { AccountState, LinkState, ShownGame } from '../../shared/api';
import { HOUR, MINUTE, SECOND } from '../../shared/time';

const TRIES_AGAIN = 'Plippy tries again every minute.';

/** Like a stopwatch: 4:05, or 1:02:03. */
export function formatElapsed(milliseconds: number): string {
  const elapsed = Math.max(0, milliseconds);
  const hours = Math.floor(elapsed / HOUR);
  const minutes = Math.floor((elapsed % HOUR) / MINUTE);
  const seconds = Math.floor((elapsed % MINUTE) / SECOND);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return hours
    ? `${String(hours)}:${pad(minutes)}:${pad(seconds)}`
    : `${String(minutes)}:${pad(seconds)}`;
}

export interface Summary {
  title: string;
  note: string;
}

/** Says how things are going, or what to do next. */
export function summarize({ discord, link, showing }: AccountState): Summary {
  if (!discord.isConnected) {
    return {
      title: 'Sign in to Discord again',
      note: 'Discord ended the sign-in, so your status isn’t updating.',
    };
  }
  if (!link) {
    return { title: 'Link your Switch', note: 'Paste the presence URL you got from nxapi.' };
  }
  if (discord.problem) return { title: 'Discord isn’t taking updates', note: TRIES_AGAIN };
  if (link.isPaused) {
    return { title: 'Paused', note: 'Discord won’t show what you play until you resume.' };
  }
  if (showing) {
    return {
      title: 'Discord shows what you’re playing',
      note: 'You can close this page. Plippy keeps going without it.',
    };
  }
  if (link.problem) return { title: 'Can’t see your Switch', note: TRIES_AGAIN };
  return {
    title: 'Ready when you are',
    note: 'Start a game and Discord shows it within a few minutes. You can close this page.',
  };
}

export function describeSwitch(link: LinkState, now: number): string {
  const { isPaused, playing, checkedAt, problem } = link;
  if (isPaused) return 'Not checking while paused.';
  // Nobody knows whether a game is open. The problem is shown right below.
  if (problem && !playing) return '';
  if (checkedAt === null) return 'Checking your Switch…';
  const minutes = Math.floor((now - checkedAt) / MINUTE);
  const checked = minutes > 0 ? `${String(minutes)} min ago` : 'just now';
  return `${playing ? `Playing ${playing.name}` : 'No game open'}. Checked ${checked}.`;
}

export const describePlatform = ({ details, platform }: ShownGame): string =>
  details ? `${details}, on ${platform}` : `on ${platform}`;
