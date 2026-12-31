import { printName } from './config';
import { lastCompleteRound } from './progress';
import type { WrbData } from './queries';
import { standings, whitePoints, type Standing } from './standings';
import type { OddsPoint, WrbGame, WrbPlayer } from './types';

export const RESULT_WORDS = {
  1: { word: 'Win', letter: 'W', tone: 'win' },
  0.5: { word: 'Draw', letter: 'D', tone: 'draw' },
  0: { word: 'Loss', letter: 'L', tone: 'loss' },
} as const;

export interface PlayerGameEntry {
  /** "round/game" on Lichess. */
  path: string;
  color: 'white' | 'black';
  oppName: string;
  oppRating: number | null;
  oppFed: string | null;
  oppHref: string | null;
  /** Null until it is over. */
  score: 0 | 0.5 | 1 | null;
  result: string | null;
  live: boolean;
}
/** A round of the Swiss, with or without a game, or a game of the knockout. */
export interface PlayerEntry { key: string; short: string; label: string; game: PlayerGameEntry | null }

export interface WrbPlayerView {
  player: WrbPlayer;
  standing: Standing;
  /** Rounds complete for everyone. */
  done: number;
  table: Standing[];
  entries: PlayerEntry[];
  /** Points and rank of the player, and the points of the leader, after each round. */
  progress: { points: number; rank: number; lead: number }[];
  /** Title chances, oldest first. Blitz only. */
  odds: OddsPoint[];
  avgOpponent: number | null;
}

/** `base` is the address of the event; `tableAt` the table after a round, where it is not the one of ./standings. */
export function playerView(base: string, { players, rounds, games, odds }: WrbData, fideId: number, tableAt = (through: number) => standings(players, games, through)): WrbPlayerView | null {
  const player = players.find(p => p.fideId === fideId);
  if (!player) return null;
  const byId = new Map(players.map(p => [p.fideId, p]));
  const live = new Set(rounds.filter(r => r.status === 'live').map(r => r.roundId));
  const done = lastCompleteRound(rounds, games);
  const table = tableAt(done);
  const standing = table.find(s => s.fideId === fideId) as Standing;

  const own = games.filter(g => g.whiteId === fideId || g.blackId === fideId);
  const entryOf = (g: WrbGame): PlayerGameEntry => {
    const white = g.whiteId === fideId;
    const oppId = white ? g.blackId : g.whiteId;
    const opp = oppId === null ? undefined : byId.get(oppId);
    const w = g.result === null ? null : whitePoints(g.result);
    return {
      path: `${g.roundId}/${g.gameId}`, color: white ? 'white' : 'black',
      oppName: opp ? printName(opp.name, opp.fed) : printName(white ? g.blackName : g.whiteName), oppRating: opp?.rating || null, oppFed: opp?.fed ?? null,
      oppHref: opp ? `${base}/players/${opp.fideId}` : null,
      score: w === null ? null : (white ? w : 1 - w) as 0 | 0.5 | 1, result: g.result, live: live.has(g.roundId),
    };
  };
  const swiss = own.filter(g => g.stage === 'swiss');
  const last = Math.max(done, ...swiss.map(g => g.number));
  const entries: PlayerEntry[] = Array.from({ length: last }, (_, i) => {
    const g = swiss.find(x => x.number === i + 1);
    return { key: `r${i + 1}`, short: `R${i + 1}`, label: `Round ${i + 1}`, game: g ? entryOf(g) : null };
  });
  for (const stage of ['semi', 'final'] as const) {
    for (const g of own.filter(x => x.stage === stage).sort((a, b) => a.number - b.number)) {
      const sd = g.number > 4;
      const name = stage === 'semi' ? 'Semifinal' : 'Final';
      entries.push({ key: `${stage}${g.number}`, short: `${stage === 'semi' ? 'SF' : 'F'}${sd ? ' SD' : g.number}`, label: `${name}, ${sd ? 'sudden death' : `game ${g.number}`}`, game: entryOf(g) });
    }
  }

  const progress = Array.from({ length: done }, (_, i) => {
    const t = i + 1 === done ? table : tableAt(i + 1);
    const me = t.find(s => s.fideId === fideId) as Standing;
    return { points: me.points, rank: me.rank, lead: Math.max(...t.map(s => s.points)) };
  });
  const met = entries.flatMap(e => (e.game && e.game.score !== null && e.game.oppRating ? [e.game.oppRating] : []));
  return {
    player, standing, done, table, entries, progress,
    odds: odds.filter(o => o.fideId === fideId).sort((a, b) => a.seq - b.seq),
    avgOpponent: met.length ? Math.round(met.reduce((a, b) => a + b, 0) / met.length) : null,
  };
}
