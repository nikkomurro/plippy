import { afterEach, describe, expect, it, vi } from 'vitest';

import type { FoundGame } from '../../src/shared/api';
import {
  rankGames,
  searchGames,
  toSearchTerms,
} from '../../src/worker/integrations/nintendo-store';

const game = (name: string, system = 'Nintendo Switch'): FoundGame => ({
  name,
  image: null,
  system,
});

afterEach(() => vi.restoreAllMocks());

describe('toSearchTerms', () => {
  it.each([
    ['NieR:Automata', 'NieR Automata'],
    ['*:* OR (x)', 'OR x'],
    ['Pokémon', 'Pokémon'],
    ['ゼルダ', 'ゼルダ'],
    ['Luigi’s Mansion 3', 'Luigi’s Mansion 3'],
    ['***', ''],
  ])('turns %j into %j', (query, terms) => {
    expect(toSearchTerms(query)).toBe(terms);
  });
});

describe('rankGames', () => {
  it('puts full matches first, and Switch games ahead among those', () => {
    const games = [
      game('Mario Party'),
      game('Mario Kart 7', 'Nintendo 3DS'),
      game('Mario Kart 8 Deluxe'),
    ];
    expect(rankGames(games, 'mario kart').map(({ name }) => name)).toEqual([
      'Mario Kart 8 Deluxe',
      'Mario Kart 7',
      'Mario Party',
    ]);
  });

  it('looks past accents, capitals and apostrophes', () => {
    const games = [game('Zelda'), game('Pokémon Violet'), game('Luigi’s Mansion')];
    expect(rankGames(games, 'POKEMON')[0]?.name).toBe('Pokémon Violet');
    expect(rankGames(games, 'luigis mansion')[0]?.name).toBe('Luigi’s Mansion');
  });
});

describe('searchGames', () => {
  it('doesn’t ask the store about nothing', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch');
    expect(await searchGames('?!')).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    ['is down', () => Promise.resolve(new Response('', { status: 500 })), 'HTTP 500'],
    ['answers oddly', () => Promise.resolve(Response.json({})), 'Unexpected answer'],
    ['is slow', () => Promise.reject(new DOMException('', 'TimeoutError')), 'Timed out'],
    ['is gone', () => Promise.reject(new TypeError('Network')), 'Unreachable'],
  ])('fails clearly when the store %s', async (_what, respond, message) => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(respond);
    await expect(searchGames('zelda')).rejects.toThrow(message);
  });
});
