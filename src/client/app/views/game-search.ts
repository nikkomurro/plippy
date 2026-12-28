import type { FoundGame, Game } from '../../../shared/api';
import { api } from '../api-client';
import { byId, createElement, toMessage } from '../dom';
import { renderCover } from './cover';

const TYPING_PAUSE = 300;

export interface GameSearch {
  focus(): void;
  /** What to offer while the search box is empty. */
  setRecentGames(games: Game[]): void;
}

/** Puts a search box with cover tiles into `host`. */
export function mountGameSearch(
  host: HTMLElement,
  onPick: (game: Game) => Promise<void>,
): GameSearch {
  host.append(byId('search-template', HTMLTemplateElement).content.cloneNode(true));
  const input = find(host, 'input', HTMLInputElement);
  const status = find(host, '.search-status', HTMLElement);
  const tiles = find(host, '.tiles', HTMLElement);
  const asTyped = find(host, '.as-typed', HTMLButtonElement);

  let recentGames: Game[] = [];
  let typingTimer: number | undefined;
  /** Answers can arrive out of order, so only the newest search may show its results. */
  let newestSearch = 0;

  const getQuery = (): string => input.value.trim();

  function showTiles(games: (Game | FoundGame)[]): void {
    tiles.classList.remove('waiting');
    tiles.replaceChildren(...games.map((game) => createTile(game, () => void pick(game))));
  }

  function showRecentGames(): void {
    newestSearch++;
    asTyped.hidden = true;
    status.textContent = recentGames.length
      ? 'Recent'
      : 'Search for a game and click it. Friends see it right away.';
    showTiles(recentGames);
  }

  async function pick({ name, image }: Game): Promise<void> {
    try {
      await onPick({ name, image });
      clearTimeout(typingTimer);
      input.value = '';
      showRecentGames();
      scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      status.textContent = toMessage(error);
    }
  }

  async function search(): Promise<void> {
    const query = getQuery();
    if (!query) {
      showRecentGames();
      return;
    }
    const search = ++newestSearch;
    status.textContent = 'Searching…';
    tiles.classList.add('waiting');
    try {
      const games = await api.searchGames(query);
      if (search !== newestSearch) return;
      status.textContent = games.length
        ? 'Click the one you’re playing'
        : 'Nintendo’s store has no match for that.';
      showTiles(games);
    } catch (error) {
      if (search !== newestSearch) return;
      status.textContent = toMessage(error);
      showTiles([]);
    }
  }

  input.addEventListener('input', () => {
    const query = getQuery();
    asTyped.hidden = !query;
    asTyped.textContent = `Just show “${query}”`;
    clearTimeout(typingTimer);
    typingTimer = window.setTimeout(() => void search(), query ? TYPING_PAUSE : 0);
  });
  asTyped.addEventListener('click', () => void pick({ name: getQuery(), image: null }));
  showRecentGames();

  return {
    focus() {
      input.focus();
    },
    setRecentGames(games) {
      if (JSON.stringify(games) === JSON.stringify(recentGames)) return;
      recentGames = games;
      if (!getQuery()) showRecentGames();
    },
  };
}

function createTile(game: Game | FoundGame, onPick: () => void): HTMLElement {
  const cover = createElement('span', 'cover');
  renderCover(cover, game);
  const tile = createElement('button', 'tile', cover, createElement('span', 'name', game.name));
  tile.type = 'button';
  tile.title = game.name;
  tile.addEventListener('click', onPick);
  if ('system' in game) tile.append(createElement('span', 'system', game.system));
  return createElement('li', '', tile);
}

function find<T extends HTMLElement>(host: HTMLElement, selector: string, type: new () => T): T {
  const element = host.querySelector(selector);
  if (!(element instanceof type)) throw new Error(`The search has no ${selector}.`);
  return element;
}
