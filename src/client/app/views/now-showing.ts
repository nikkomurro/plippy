import type { AccountState } from '../../../shared/api';
import { SECOND } from '../../../shared/time';
import type { AccountStore } from '../account-store';
import { api } from '../api-client';
import { byId, onClick } from '../dom';
import { describeShowing, describeWhatsNext, formatElapsed } from '../format';
import { renderCover } from './cover';

/** The top of the app: the Discord connection, and what friends see right now. */
export function mountNowShowing(store: AccountStore): void {
  const discord = byId('discord', HTMLElement);
  const discordProblem = byId('discord-problem', HTMLElement);
  const signInAgain = byId('discord-again', HTMLElement);
  const card = byId('now', HTMLElement);
  const cover = byId('now-cover', HTMLElement);
  const name = byId('now-name', HTMLElement);
  const detail = byId('now-detail', HTMLElement);
  const timer = byId('now-timer', HTMLElement);
  const note = byId('now-note', HTMLElement);
  const stop = byId('stop', HTMLButtonElement);

  onClick(stop, byId('action-problem', HTMLElement), () => {
    const goesBack = store.state?.mode === 'manual' && store.state.link !== null;
    return store.update(goesBack ? api.follow() : api.stop());
  });

  function render(state: AccountState): void {
    const { showing, mode } = state;
    const { isConnected, problem } = state.discord;
    discord.textContent = isConnected
      ? `Connected to Discord as ${state.user}`
      : 'Not connected to Discord';
    discord.classList.toggle('connected', isConnected);
    discordProblem.textContent = problem;
    signInAgain.hidden = isConnected;

    card.classList.toggle('live', showing !== null && isConnected && !problem);
    renderCover(cover, showing);
    name.textContent = showing?.name ?? 'Nothing showing';
    detail.textContent = describeShowing(state);
    note.textContent = describeWhatsNext(state);
    stop.hidden = mode === 'off';
    stop.textContent = toStopLabel(state);
    renderTimer();
  }

  function renderTimer(): void {
    const since = store.state?.showing?.since;
    timer.textContent = since ? `${formatElapsed(Date.now() - since)} elapsed` : '';
  }

  store.subscribe(render);
  setInterval(renderTimer, SECOND);
}

function toStopLabel({ mode, link }: AccountState): string {
  if (mode === 'auto') return 'Stop following';
  return link ? 'Go back to my Switch' : 'Stop showing';
}
