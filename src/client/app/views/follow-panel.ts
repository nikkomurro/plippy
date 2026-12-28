import type { AccountState } from '../../../shared/api';
import { SECOND } from '../../../shared/time';
import type { AccountStore } from '../account-store';
import { api } from '../api-client';
import { attempt, byId, onClick } from '../dom';
import { describeLink } from '../format';
import { mountGameSearch } from './game-search';

/** The "Follow my Switch" tab: linking a Switch, and what it reports once linked. */
export function mountFollowPanel(store: AccountStore): void {
  mountLinkForm(store);

  const setup = byId('follow-setup', HTMLElement);
  const linked = byId('follow-linked', HTMLElement);
  const title = byId('follow-title', HTMLElement);
  const status = byId('follow-status', HTMLElement);
  const problem = byId('follow-problem', HTMLElement);
  const start = byId('follow-start', HTMLButtonElement);
  const relabel = byId('relabel', HTMLElement);
  const relabelOpen = byId('relabel-open', HTMLButtonElement);
  const relabelUndo = byId('relabel-undo', HTMLButtonElement);

  const actionProblem = byId('action-problem', HTMLElement);
  onClick(start, actionProblem, () => store.update(api.follow()));
  onClick(relabelUndo, actionProblem, () => store.update(api.undoRelabel()));
  onClick(byId('unlink', HTMLButtonElement), actionProblem, () => store.update(api.unlink()));

  const search = mountGameSearch(byId('relabel-search', HTMLElement), async (game) => {
    await store.update(api.relabel(game));
    relabel.hidden = true;
  });
  relabelOpen.addEventListener('click', () => {
    relabel.hidden = !relabel.hidden;
    if (!relabel.hidden) search.focus();
  });

  function render({ link, recentGames, mode }: AccountState): void {
    setup.hidden = link !== null;
    linked.hidden = link === null;
    search.setRecentGames(recentGames);
    if (!link) return;

    title.textContent = `Linked to ${link.account || 'your Switch'}`;
    problem.textContent = link.problem;
    start.hidden = mode === 'auto';
    relabelOpen.hidden = link.playing === null;
    relabelUndo.hidden = !link.isRelabelled;
    if (link.playing === null) relabel.hidden = true;
    renderStatus();
  }

  function renderStatus(): void {
    const { state } = store;
    if (state?.link) {
      status.textContent = describeLink(state.link, state.mode === 'auto', Date.now());
    }
  }

  store.subscribe(render);
  setInterval(renderStatus, SECOND);
}

function mountLinkForm(store: AccountStore): void {
  const url = byId('link-url', HTMLInputElement);
  const button = byId('link-button', HTMLButtonElement);
  const problem = byId('link-problem', HTMLElement);
  byId('link-form', HTMLFormElement).addEventListener('submit', (event) => {
    event.preventDefault();
    void attempt(button, problem, async () => {
      await store.update(api.link(url.value));
      url.value = '';
    });
  });
}
