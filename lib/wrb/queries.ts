import { cacheLife, cacheTag } from 'next/cache';

import { wrbTag } from './config';
import { readGames, readOdds, readPlayers, readRounds } from './store';
import type { OddsPoint, WrbEvent, WrbGame, WrbPlayer, WrbRound } from './types';

export interface WrbData { players: WrbPlayer[]; rounds: WrbRound[]; games: WrbGame[]; odds: OddsPoint[] }

const isMissingRelation = (err: unknown) => (err as { code?: string } | null)?.code === '42P01';

/** Everything stored about one event. The sync refreshes it by tag; before the first sync there are no tables and it is empty. */
export async function getWrbData(event: WrbEvent): Promise<WrbData> {
  'use cache';
  cacheLife('hours');
  cacheTag(wrbTag(event));
  try {
    const [players, rounds, games, odds] = await Promise.all([readPlayers(event), readRounds(event), readGames(event), readOdds(event)]);
    return { players, rounds, games, odds };
  } catch (err) {
    if (!isMissingRelation(err)) {
      console.error(`[wrb] ${event} failed:`, err instanceof Error ? err.stack : JSON.stringify(err));
      throw err;
    }
    return { players: [], rounds: [], games: [], odds: [] };
  }
}
