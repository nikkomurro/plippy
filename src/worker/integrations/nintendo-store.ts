/** Searches Nintendo's European store, which also lists the older games in the Classics apps. */

import * as z from 'zod';

import type { FoundGame } from '../../shared/api';
import { SECOND } from '../../shared/time';
import { isTimeout, readJson, toHttpsUrl, USER_AGENT } from './http';

const SEARCH_URL = 'https://searching.nintendo-europe.com/en/select';
const TIMEOUT = 10 * SECOND;
const FETCHED_RESULTS = 40;
const SHOWN_RESULTS = 12;

const searchResponse = z.object({
  response: z.object({
    docs: z.array(
      z.object({
        title: z.string().nullish(),
        image_url_sq_s: z.string().nullish(),
        image_url: z.string().nullish(),
        system_names_txt: z.array(z.string()).nullish(),
      }),
    ),
  }),
});

export class NintendoStoreError extends Error {
  override name = 'NintendoStoreError';
}

/** Throws a NintendoStoreError when the store gives no usable answer. */
export async function searchGames(query: string): Promise<FoundGame[]> {
  const terms = toSearchTerms(query);
  if (!terms) return [];

  const response = await requestSearch(terms);
  if (!response.ok) throw new NintendoStoreError(`HTTP ${String(response.status)}`);
  const { success, data } = searchResponse.safeParse(await readJson(response));
  if (!success) throw new NintendoStoreError('Unexpected answer');

  const games = data.response.docs.flatMap(
    ({ title, image_url_sq_s, image_url, system_names_txt }) => {
      const system = system_names_txt?.[0] ?? '';
      if (!title || system === 'Smart device') return [];
      return { name: title, image: toHttpsUrl(image_url_sq_s ?? image_url), system };
    },
  );
  return rankGames(games, query).slice(0, SHOWN_RESULTS);
}

async function requestSearch(terms: string): Promise<Response> {
  const query = new URLSearchParams({
    q: terms,
    fq: 'type:GAME',
    fl: 'title,image_url_sq_s,image_url,system_names_txt',
    rows: String(FETCHED_RESULTS),
    wt: 'json',
  });
  try {
    return await fetch(`${SEARCH_URL}?${query.toString()}`, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(TIMEOUT),
    });
  } catch (error) {
    throw new NintendoStoreError(isTimeout(error) ? 'Timed out' : 'Unreachable');
  }
}

/** Drops punctuation, which this search reads as commands: the colon in NieR:Automata, for one. */
export const toSearchTerms = (query: string): string =>
  query.replace(/[^\p{L}\p{M}\p{N}'’.]+/gu, ' ').trim();

/**
 * Nintendo sorts by relevance alone, which can put a 3DS game above its Switch version. This keeps
 * that order, but with full matches first and Switch games ahead among those.
 */
export function rankGames(games: readonly FoundGame[], query: string): FoundGame[] {
  const words = simplify(query).split(' ');
  const rank = ({ name, system }: FoundGame): number => {
    const title = simplify(name);
    const isFullMatch = words.every((word) => title.includes(word));
    return (isFullMatch ? 0 : 2) + (system.startsWith('Nintendo Switch') ? 0 : 1);
  };
  return games.toSorted((a, b) => rank(a) - rank(b));
}

/** Without accents, capitals and punctuation, so "Pokémon" matches "pokemon". */
const simplify = (text: string): string =>
  text
    .normalize('NFD')
    .toLowerCase()
    .replace(/[\p{M}'’]/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
