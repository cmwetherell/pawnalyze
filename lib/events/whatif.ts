/** "What if": results a reader picks for games still to play. Runs in the browser, so nothing here may import the server's code. */
import type { ForecastInput } from './simulate';
import type { EventOdds } from './types';

export const WHAT_IF_SIMS = 20_000;
/** Two samples of the same odds differ by less than this, so a smaller move is not shown. */
export const WHAT_IF_NOISE = 0.01;

export interface WhatIfGame {
  id: string;
  /** Round, or game of a match; without pairings, which of the games between the two. */
  number: number;
  a: number;
  b: number;
  /** `a` has the white pieces; otherwise the colors are not known. */
  colors: boolean;
}

export interface WhatIfStart extends Omit<ForecastInput, 'sims' | 'gone' | 'seed'> {
  gone: number[];
  open: WhatIfGame[];
  /** How the games are listed: by round once all pairings are known, else by player. */
  by: 'round' | 'player' | 'match';
}

/** Points of player `a`, by game. */
export type Picks = Record<string, 1 | 0.5 | 0>;
export type WhatIfAnswer = { odds: EventOdds[] } | { failed: true };

/** A picked game counts as played: it gives the points and, like a real result, moves what we think of both players. */
export function inputWith({ open, gone, by: _, ...start }: WhatIfStart, picks: Picks, sims = WHAT_IF_SIMS): ForecastInput {
  const result = { 1: '1-0', 0.5: '1/2-1/2', 0: '0-1' } as const;
  const known = new Set(start.games.map(g => g.gameId));
  return {
    ...start, sims, gone: new Set(gone),
    games: [
      ...start.games.map(g => (g.result === null && g.gameId in picks ? { ...g, result: result[picks[g.gameId]] } : g)),
      ...open.filter(g => g.id in picks && !known.has(g.id)).map(g => ({
        gameId: g.id, roundId: '', stage: 'swiss' as const, number: start.config.kind === 'match' ? g.number : start.done + 1, board: 0, whiteId: g.a, blackId: g.b, whiteName: '', blackName: '', result: result[picks[g.id]],
      })),
    ],
  };
}
