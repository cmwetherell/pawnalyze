/**
 * The game model behind the blitz forecast: Elo with a small White edge and a draw rate that falls as the gap grows, and a
 * strength for each player that starts at the published blitz rating and moves with the results of this tournament.
 */
import { whitePoints } from './standings';
import type { WrbGame, WrbPlayer } from './types';

export const MODEL = {
  /** Elo points the white pieces are worth. */
  whiteEdge: 20,
  /** Share of draws between equal players; the women's blitz has had fewer. */
  drawRate: 0.3,
  /** How far a player's strength this week may be from the rating (one standard deviation, Elo). */
  ratingSd: 110,
};
export type ModelParams = typeof MODEL;
export const modelFor = (section: 'open' | 'women'): ModelParams => (section === 'women' ? { ...MODEL, drawRate: 0.2 } : MODEL);

const C = Math.LN10 / 400;
export const expected = (diff: number): number => 1 / (1 + Math.exp(-C * diff));

/** Win and draw chances of White, `diff` = White's strength minus Black's. */
export function outcome(diff: number, m: ModelParams = MODEL): { win: number; draw: number } {
  const e = expected(diff + m.whiteEdge);
  const draw = m.drawRate * 4 * e * (1 - e);
  return { win: e - draw / 2, draw };
}

export interface Strength { mean: number; sd: number }

/** Most likely strength of each player given the rating and the games so far, with what is still uncertain about it. */
export function strengths(players: WrbPlayer[], games: WrbGame[], m: ModelParams = MODEL): Map<number, Strength> {
  const est = new Map(players.map(p => [p.fideId, p.rating]));
  const faced = new Map<number, { opp: number; score: number; edge: number }[]>();
  for (const g of games) {
    if (!g.result || g.whiteId === null || g.blackId === null || !est.has(g.whiteId) || !est.has(g.blackId)) continue;
    const w = whitePoints(g.result);
    const push = (id: number, x: { opp: number; score: number; edge: number }) => { const l = faced.get(id); if (l) l.push(x); else faced.set(id, [x]); };
    push(g.whiteId, { opp: g.blackId, score: w, edge: m.whiteEdge });
    push(g.blackId, { opp: g.whiteId, score: 1 - w, edge: -m.whiteEdge });
  }
  const prior = 1 / m.ratingSd ** 2;
  let out = new Map<number, Strength>();
  for (let pass = 0; pass < 12; pass++) {
    out = new Map(players.map(p => {
      const s = est.get(p.fideId) as number;
      let grad = (p.rating - s) * prior;
      let info = prior;
      for (const f of faced.get(p.fideId) ?? []) {
        const e = expected(s - (est.get(f.opp) as number) + f.edge);
        grad += C * (f.score - e);
        info += C * C * e * (1 - e);
      }
      return [p.fideId, { mean: s + grad / info, sd: Math.sqrt(1 / info) }];
    }));
    for (const [id, v] of out) est.set(id, v.mean);
  }
  return out;
}
