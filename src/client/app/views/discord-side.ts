import type { AccountState } from '../../../shared/api';
import { SECOND } from '../../../shared/time';
import type { AccountStore } from '../account-store';
import { byId } from '../dom';
import { describePlatform, formatElapsed } from '../format';
import { renderCover } from './cover';

/** The right of the bridge: what friends see on Discord. */
export function mountDiscordSide(store: AccountStore): void {
  const avatar = byId('avatar', HTMLElement);
  const user = byId('user', HTMLElement);
  const activity = byId('activity', HTMLElement);
  const noActivity = byId('no-activity', HTMLElement);
  const cover = byId('shown-cover', HTMLElement);
  const name = byId('shown-name', HTMLElement);
  const platform = byId('shown-platform', HTMLElement);
  const timer = byId('shown-timer', HTMLElement);
  const problem = byId('discord-problem', HTMLElement);
  const signInAgain = byId('discord-again', HTMLElement);

  function render(state: AccountState): void {
    const { isConnected } = state.discord;
    const showing = isConnected ? state.showing : null;
    avatar.textContent = state.user.charAt(0).toUpperCase();
    user.textContent = state.user;
    activity.hidden = showing === null;
    noActivity.hidden = showing !== null;
    renderCover(cover, showing);
    name.textContent = showing?.name ?? '';
    platform.textContent = showing ? describePlatform(showing) : '';
    // The summary already says it when they have to sign in again.
    problem.textContent = isConnected ? state.discord.problem : '';
    signInAgain.hidden = isConnected;
    renderTimer();
  }

  function renderTimer(): void {
    const since = store.state?.showing?.since;
    timer.textContent = since ? formatElapsed(Date.now() - since) : '';
  }

  store.subscribe(render);
  setInterval(renderTimer, SECOND);
}
