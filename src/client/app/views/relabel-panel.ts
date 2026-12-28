import type { FoundGame, Game } from '../../../shared/api';
import type { AccountStore } from '../account-store';
import { api } from '../api-client';
import { byId, createElement, onClick, toMessage } from '../dom';
import { renderCover } from './cover';

const TYPING_PAUSE = 300;

/** Picking another game to show, for collections that only report their own name. */
export function mountRelabelPanel(store: AccountStore): void {
  const open = byId('relabel-open', HTMLButtonElement);
  const undo = byId('relabel-undo', HTMLButtonElement);
  const panel = byId('relabel', HTMLElement);
  const note = byId('relabel-note', HTMLElement);
  const input = byId('search', HTMLInputElement);
  const status = byId('search-status', HTMLElement);
  const results = byId('results', HTMLElement);
  const asTyped = byId('as-typed', HTMLButtonElement);

  let typingTimer: number | undefined;
  /** Answers can arrive out of order, so only the newest search may show its results. */
  let newestSearch = 0;

  const getQuery = (): string => input.value.trim();

  function close(): void {
    panel.hidden = true;
    open.focus();
  }

  function showResults(message: string, games: FoundGame[]): void {
    status.textContent = message;
    results.replaceChildren(...games.map((game) => createResult(game, () => void pick(game))));
  }

  async function pick({ name, image }: Game): Promise<void> {
    try {
      await store.update(api.relabel({ name, image }));
      close();
    } catch (error) {
      status.textContent = toMessage(error);
    }
  }

  async function search(query: string): Promise<void> {
    const search = ++newestSearch;
    if (!query) {
      showResults('', []);
      return;
    }
    status.textContent = 'Searching…';
    try {
      const games = await api.searchGames(query);
      if (search !== newestSearch) return;
      showResults(games.length ? '' : 'Nintendo’s store has no match for that.', games);
    } catch (error) {
      if (search === newestSearch) showResults(toMessage(error), []);
    }
  }

  open.addEventListener('click', () => {
    panel.hidden = !panel.hidden;
    if (!panel.hidden) input.focus();
  });
  onClick(undo, byId('action-problem', HTMLElement), async () => {
    await store.update(api.undoRelabel());
    close();
  });
  asTyped.addEventListener('click', () => void pick({ name: getQuery(), image: null }));
  input.addEventListener('input', () => {
    const query = getQuery();
    asTyped.hidden = !query;
    asTyped.textContent = `Just show “${query}”`;
    clearTimeout(typingTimer);
    typingTimer = window.setTimeout(() => void search(query), query ? TYPING_PAUSE : 0);
  });

  store.subscribe(({ link }) => {
    const playing = link?.playing?.name;
    open.hidden = !playing;
    undo.hidden = !link?.isRelabelled;
    if (!playing) {
      panel.hidden = true;
      return;
    }
    note.textContent = `For collections like Nintendo Classics. Plippy remembers your choice for “${playing}”.`;
    undo.textContent = `Go back to “${playing}”`;
  });
}

function createResult(game: FoundGame, onPick: () => void): HTMLElement {
  const cover = createElement('span', 'cover');
  renderCover(cover, game);
  const button = createElement(
    'button',
    'result',
    cover,
    createElement('span', 'name', game.name),
    createElement('span', 'system', game.system),
  );
  button.type = 'button';
  button.addEventListener('click', onPick);
  return createElement('li', '', button);
}
