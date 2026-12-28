import type { Game } from '../../shared/api';

const MAX_RECENT_GAMES = 9;

/** Puts a game at the front of the list, without repeating it. */
export function addRecentGame(recentGames: readonly Game[], game: Game): Game[] {
  const others = recentGames.filter(
    ({ name, image }) => name !== game.name || image !== game.image,
  );
  return [game, ...others].slice(0, MAX_RECENT_GAMES);
}
