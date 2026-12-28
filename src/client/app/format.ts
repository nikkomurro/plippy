/** The app's wording for things that depend on the state or the clock. */

import type { AccountState, LinkState, MemberList } from '../../shared/api';
import { HOUR, MINUTE, SECOND } from '../../shared/time';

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

export function describeShowing({ showing, mode, link }: AccountState): string {
  if (showing) {
    const platform = `on ${showing.platform}`;
    return showing.details ? `${showing.details}, ${platform}` : platform;
  }
  if (mode === 'auto') return 'Start a game on your Switch and it appears here.';
  return link ? 'Follow your Switch, or pick a game.' : 'Link your Switch, or pick a game.';
}

export function describeWhatsNext({ mode, endsAt, link }: AccountState): string {
  if (mode === 'auto') return 'You can close this page. Your status keeps updating.';
  if (endsAt === null) return '';
  const time = new Date(endsAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const event = link ? 'goes back to following your Switch' : 'clears by itself';
  return `You can close this page. At ${time} it ${event}.`;
}

export function describeLink(link: LinkState, isFollowing: boolean, now: number): string {
  if (!isFollowing) return 'Not following it right now.';
  if (link.checkedAt === null) return 'Checking your Switch…';
  const playing = link.playing ? `It’s playing ${link.playing}.` : 'It isn’t in a game.';
  const minutes = Math.floor((now - link.checkedAt) / MINUTE);
  const checked = minutes > 0 ? `${String(minutes)} min ago` : 'just now';
  return `${playing} Checked ${checked}.`;
}

export function describeOpenness({ isOpen, members, capacity }: MemberList): string {
  if (!isOpen) return 'Nobody new can join. People who already joined can still use it.';
  if (members.length >= capacity) return 'All places are taken, so nobody new can join.';
  return `Anyone can join until all ${String(capacity)} places are taken.`;
}
