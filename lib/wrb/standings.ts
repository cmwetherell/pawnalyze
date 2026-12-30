import type { WrbGame, WrbPlayer, WrbResult } from './types';

export interface Standing {
  fideId: number;
  player: WrbPlayer;
  rank: number;
  points: number;
  buchholzCut1: number;
  buchholz: number;
  /** One per round of the Swiss: points scored, or null where the player had no game. */
  form: (number | null)[];
}

export const whitePoints = (r: WrbResult): number => (r === '1-0' ? 1 : r === '0-1' ? 0 : 0.5);

/** Points from the Swiss games of rounds 1 to `through`. */
export function gamePoints(games: WrbGame[], through: number): Map<number, number> {
  const out = new Map<number, number>();
  const add = (id: number | null, p: number) => { if (id !== null) out.set(id, (out.get(id) ?? 0) + p); };
  for (const g of games) {
    if (g.stage !== 'swiss' || g.number > through || !g.result) continue;
    const w = whitePoints(g.result);
    add(g.whiteId, w);
    add(g.blackId, 1 - w);
  }
  return out;
}

/**
 * Points chess-results has that no game on Lichess explains (byes and forfeits), up to and including round `through`.
 * `games` must be all that is stored: while rounds are still missing the difference means nothing, and there are none.
 */
export function extraPoints(players: WrbPlayer[], games: WrbGame[], through: number): Map<number, number> {
  const after = players.find(p => p.official)?.official?.afterRound ?? 0;
  const swiss = games.filter(g => g.stage === 'swiss' && g.result && g.number <= after);
  if (new Set(swiss.map(g => g.number)).size < after) return new Map();
  const played = gamePoints(swiss, after);
  const seen = new Map<number, Set<number>>();
  for (const g of swiss) for (const id of [g.whiteId, g.blackId]) if (id !== null) seen.set(id, (seen.get(id) ?? new Set()).add(g.number));
  return new Map(players.flatMap(p => {
    if (!p.official) return [];
    // They were given in rounds without a game: no more than one for each of those so far.
    let free = 0;
    for (let r = 1; r <= Math.min(through, after); r++) if (!seen.get(p.fideId)?.has(r)) free++;
    const extra = Math.min(free, p.official.points - (played.get(p.fideId) ?? 0));
    return extra > 0 ? [[p.fideId, extra] as const] : [];
  }));
}

/**
 * The table after round `through`. Where chess-results has published that round its order is used as it stands; otherwise
 * points and Buchholz are worked out from the games, which can differ from the official tiebreaks where a player had a bye.
 */
export function standings(players: WrbPlayer[], games: WrbGame[], through: number): Standing[] {
  const official = players.find(p => p.official)?.official?.afterRound ?? 0;
  const points = gamePoints(games, through);
  const extra = extraPoints(players, games, through);
  const form = new Map<number, (number | null)[]>(players.map(p => [p.fideId, Array<number | null>(through).fill(null)]));
  for (const g of games) {
    if (g.stage !== 'swiss' || g.number > through || !g.result) continue;
    const w = whitePoints(g.result);
    const [a, b] = [g.whiteId, g.blackId].map(id => (id === null ? undefined : form.get(id)));
    if (a) a[g.number - 1] = w;
    if (b) b[g.number - 1] = 1 - w;
  }
  const total = (id: number) => (points.get(id) ?? 0) + (extra.get(id) ?? 0);
  const faced = new Map<number, number[]>();
  for (const g of games) {
    if (g.stage !== 'swiss' || g.number > through || !g.result || g.whiteId === null || g.blackId === null) continue;
    for (const [me, opp] of [[g.whiteId, g.blackId], [g.blackId, g.whiteId]]) faced.set(me, [...(faced.get(me) ?? []), total(opp)]);
  }
  const rows = players.map(p => {
    const published = official === through ? p.official : null;
    const met = faced.get(p.fideId) ?? [];
    const sum = met.reduce((a, b) => a + b, 0);
    return {
      fideId: p.fideId, player: p, rank: 0,
      points: published?.points ?? total(p.fideId),
      buchholzCut1: published?.buchholzCut1 ?? (met.length ? sum - Math.min(...met) : 0),
      buchholz: published?.buchholz ?? sum,
      form: form.get(p.fideId) ?? [],
    };
  });
  rows.sort((a, b) => (official === through ? (a.player.official?.rank ?? 1e9) - (b.player.official?.rank ?? 1e9) : 0)
    || b.points - a.points || b.buchholzCut1 - a.buchholzCut1 || b.buchholz - a.buchholz || b.player.rating - a.player.rating);
  rows.forEach((r, i) => { r.rank = i + 1; });
  return rows;
}

export interface KnockoutMatch {
  stage: 'semi' | 'final';
  /** [upper, lower] */
  players: [number, number];
  /** Points of each side so far. */
  score: [number, number];
  games: WrbGame[];
  /** Null while undecided. */
  winner: number | null;
}

/** Every match of the stage has a winner. */
export function stageDecided(games: WrbGame[], stage: 'semi' | 'final'): boolean {
  const matches = knockoutMatches(games).filter(m => m.stage === stage);
  return matches.length === (stage === 'semi' ? 2 : 1) && matches.every(m => m.winner !== null);
}

/** The matches that have at least one game on the boards, from the games themselves. */
export function knockoutMatches(games: WrbGame[]): KnockoutMatch[] {
  const out = new Map<string, KnockoutMatch>();
  const ko = games.filter(g => g.stage !== 'swiss' && g.whiteId !== null && g.blackId !== null).sort((a, b) => a.number - b.number || a.board - b.board);
  for (const g of ko) {
    const [w, b] = [g.whiteId as number, g.blackId as number];
    const key = `${g.stage}:${Math.min(w, b)}:${Math.max(w, b)}`;
    const m = out.get(key) ?? { stage: g.stage as 'semi' | 'final', players: [w, b], score: [0, 0], games: [], winner: null };
    out.set(key, m);
    m.games.push(g);
    if (!g.result) continue;
    const upper = m.players[0] === w ? whitePoints(g.result) : 1 - whitePoints(g.result);
    if (g.number <= 4) {
      m.score[0] += upper;
      m.score[1] += 1 - upper;
      if (m.score[0] > 2) m.winner = m.players[0];
      else if (m.score[1] > 2) m.winner = m.players[1];
    } else {
      // Sudden death: a draw wins the match for Black.
      m.winner = g.result === '1-0' ? w : b;
    }
  }
  return [...out.values()];
}
