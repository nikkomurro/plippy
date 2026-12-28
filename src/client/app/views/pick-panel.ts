import type { AccountStore } from '../account-store';
import { api } from '../api-client';
import { byId } from '../dom';
import { mountGameSearch } from './game-search';

/** The "Pick a game" tab. */
export function mountPickPanel(store: AccountStore): void {
  const search = mountGameSearch(byId('pick-search', HTMLElement), (game) =>
    store.update(api.pickGame(game)),
  );
  store.subscribe(({ recentGames }) => {
    search.setRecentGames(recentGames);
  });
}
