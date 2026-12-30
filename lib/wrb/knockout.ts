/** The knockout as the faces show it: who plays whom, the score of one match, and what is at stake in words. */
import { KNOCKOUT_GAMES } from './config';
import type { LiveBoard } from './live';
import { knockoutMatches, type KnockoutMatch, type Standing } from './standings';
import type { WrbGame, WrbResult } from './types';

export interface StageGame { gameId: string; number: number; whiteId: number | null; blackId: number | null; result: WrbResult | null; /** Seconds, White first; while it is played. */ clocks?: [number | null, number | null] }
export interface KnockoutScore { /** As the two were asked for. */ score: [number, number]; games: StageGame[]; winner: number | null }

export const stageGames = (boards: LiveBoard[]): StageGame[] => boards.map(b => ({
  gameId: b.id, number: b.game, whiteId: b.white.fideId, blackId: b.black.fideId,
  result: b.result === null ? null : b.result === '1-0' || b.result === '0-1' ? b.result : '1/2-1/2',
  clocks: b.result === null ? [b.white.clock, b.black.clock] : undefined,
}));

/** The game being played in a round that holds whole matches. One listed for a match already won is never played. */
export function gameOn(boards: LiveBoard[]): LiveBoard | undefined {
  const games = stageGames(boards);
  return boards.find(b => b.result === null && matchBetween(games, b.white.fideId ?? 0, b.black.fideId ?? 0).winner === null);
}

/** The match between two players, scored in the order given. */
export function matchBetween(games: StageGame[], a: number, b: number): KnockoutScore {
  const own = games.filter(g => (g.whiteId === a && g.blackId === b) || (g.whiteId === b && g.blackId === a)).sort((x, y) => x.number - y.number);
  const [m] = knockoutMatches(own.map((g): WrbGame => ({ ...g, roundId: '', stage: 'semi', board: 1, whiteName: '', blackName: '' })));
  if (!m) return { score: [0, 0], games: own, winner: null };
  return { score: m.players[0] === a ? m.score : [m.score[1], m.score[0]], games: own, winner: m.winner };
}

/** The final once both semifinals have a winner, else the two semifinals; null while the four are not known. */
export function currentStage(matches: KnockoutMatch[], table: Standing[], swissOver: boolean): { stage: 'semi' | 'final'; pairs: [number, number][] } | null {
  const place = new Map(table.map(s => [s.fideId, s.rank]));
  const bySeed = (a: number, b: number): [number, number] => ((place.get(a) ?? 99) <= (place.get(b) ?? 99) ? [a, b] : [b, a]);
  const final = matches.find(m => m.stage === 'final');
  if (final) return { stage: 'final', pairs: [bySeed(...final.players)] };
  const semis = matches.filter(m => m.stage === 'semi');
  const through = semis.flatMap(m => (m.winner === null ? [] : [m.winner]));
  if (through.length === 2) return { stage: 'final', pairs: [bySeed(through[0], through[1])] };
  if (semis.length === 2) return { stage: 'semi', pairs: semis.map(m => bySeed(...m.players)) };
  if (!swissOver || table.length < 4) return null;
  return { stage: 'semi', pairs: [[table[0].fideId, table[3].fideId], [table[1].fideId, table[2].fideId]] };
}

/** What the next game can decide. */
export function matchLine({ score, games, winner }: KnockoutScore, stage: 'semi' | 'final', ids: [number, number], names: [string, string]): string {
  const half = KNOCKOUT_GAMES / 2;
  const played = games.filter(g => g.result !== null).length;
  if (winner !== null) return `${names[winner === ids[0] ? 0 : 1]} is through to the final.`;
  if (played === 0) return `Four games for ${stage === 'semi' ? 'a place in the final' : 'the title'}.`;
  const next = played + 1;
  if (score[0] === score[1]) return played === KNOCKOUT_GAMES ? 'Level after four games. One sudden-death game decides, and a draw is enough for Black.' : played === KNOCKOUT_GAMES - 1 ? 'All square with one game left.' : `All square after ${played} game${played === 1 ? '' : 's'}.`;
  const [best, who] = score[0] > score[1] ? [score[0], names[0]] : [score[1], names[1]];
  if (best + 0.5 > half) return `A draw in game ${next} is enough for ${who} to ${stage === 'semi' ? 'reach the final' : 'take the title'}.`;
  if (best + 1 > half) return `${who} ${stage === 'semi' ? 'reaches the final' : 'takes the title'} with a win in game ${next}.`;
  return `${who} leads after ${played} game${played === 1 ? '' : 's'}.`;
}
