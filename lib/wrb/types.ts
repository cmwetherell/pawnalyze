export type WrbEvent = 'rapid-open' | 'rapid-women' | 'blitz-open' | 'blitz-women';
/** The Swiss, then (blitz only) the four-player knockout. */
export type WrbStage = 'swiss' | 'semi' | 'final';
export type WrbResult = '1-0' | '0-1' | '1/2-1/2';
export type RoundStatus = 'scheduled' | 'live' | 'finished';

export interface WrbPlayer {
  fideId: number;
  /** "Carlsen, Magnus", as registered. */
  name: string;
  title: string | null;
  fed: string;
  rating: number;
  performance: number | null;
  /** From chess-results: official rank, points and tiebreaks after `afterRound` rounds. Null until it lists the player. */
  official: { rank: number; points: number; afterRound: number; buchholzCut1: number; buchholz: number } | null;
}

export interface WrbRound {
  roundId: string;
  stage: WrbStage;
  /** Round of the Swiss, or game of the match; 5 is the sudden-death game, 0 (rounds only) every game of the stage. */
  number: number;
  name: string;
  startsAt: string | null;
  status: RoundStatus;
}

export interface WrbGame {
  gameId: string;
  roundId: string;
  stage: WrbStage;
  number: number;
  board: number;
  whiteId: number | null;
  blackId: number | null;
  whiteName: string;
  blackName: string;
  /** Null while it is being played. */
  result: WrbResult | null;
  /** A result without a move: a forfeit. Elite events only. */
  unplayed?: true;
}

export interface WrbOdds {
  fideId: number;
  pTop4: number;
  pFinal: number;
  pTitle: number;
}

/** One forecast: `seq` is the Swiss round it was made after, or 100 plus the finished knockout games. */
export interface OddsPoint extends WrbOdds { seq: number }
