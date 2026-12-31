/** Monte Carlo forecast of a round-robin, a match or a Swiss: every game still to play, from the model in ./model. */
import { expected, outcome, strengths, type ModelParams } from '@/lib/wrb/model';
import { rng } from '@/lib/wrb/simulate';
import { extraPoints, whitePoints } from '@/lib/wrb/standings';
import type { WrbGame, WrbPlayer } from '@/lib/wrb/types';
import type { EventConfig, EventOdds } from './types';

/** A round-robin has few games left to play; a Swiss has to be paired as well. */
export const SIMS = { 'round-robin': 10_000, match: 10_000, swiss: 2_500 } as const;
/** Players further down a Swiss than this do not reach the first places in any run worth counting. */
const FIELD = 120;
const PODIUM = 3;

const gaussian = (random: () => number) => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());

export interface ForecastInput {
  config: Pick<EventConfig, 'kind' | 'cycles' | 'rounds' | 'spots' | 'playoff'>;
  players: WrbPlayer[];
  /** Results and pairings known so far; a game without a result is played in every simulation. */
  games: WrbGame[];
  /** Rounds complete for everyone. */
  done: number;
  model: ModelParams;
  /** Those who play no more. */
  gone?: Set<number>;
  sims: number;
  seed?: number;
}

interface Fixture { a: number; b: number; /** Elo of the first move; 0 where the colors are not drawn. */ edge: number }

export function forecastEvent({ config, players, games, done, model, gone = new Set(), sims, seed = 2027 }: ForecastInput): EventOdds[] {
  const swiss = config.kind === 'swiss';
  const played = games.filter(g => g.result !== null && g.whiteId !== null && g.blackId !== null);
  const strength = strengths(players, played.filter(g => !g.unplayed), model);
  const extra = extraPoints(players, games, done);
  const now = new Map<number, number>(players.map(p => [p.fideId, extra.get(p.fideId) ?? 0]));
  const add = (id: number, v: number) => { if (now.has(id)) now.set(id, (now.get(id) as number) + v); };
  for (const g of played) {
    const w = whitePoints(g.result as '1-0');
    add(g.whiteId as number, w);
    add(g.blackId as number, 1 - w);
  }
  const field = [...players].sort((x, y) => (now.get(y.fideId) as number) - (now.get(x.fideId) as number) || y.rating - x.rating).slice(0, swiss ? FIELD : players.length);
  const n = field.length;
  if (n < 2) return [];
  const at = new Map(field.map((p, i) => [p.fideId, i]));
  const base = Float64Array.from(field, p => now.get(p.fideId) as number);
  const random = rng(seed + played.length * 7919 + done);

  // Games so far between each pair, and what is known of the round being played.
  const met = new Uint8Array(n * n);
  const colors0 = new Int8Array(n);
  const pending: Fixture[] = [];
  /** Finished games among the field, for the tiebreaks. */
  const settled: { a: number; b: number; w: number }[] = [];
  let current = done;
  for (const g of games) {
    const [a, b] = [at.get(g.whiteId ?? -1), at.get(g.blackId ?? -1)];
    if (a === undefined || b === undefined) continue;
    met[a * n + b]++;
    met[b * n + a]++;
    colors0[a]++;
    colors0[b]--;
    if (g.result === null && (gone.has(field[a].fideId) || gone.has(field[b].fideId))) continue;
    if (g.result === null) pending.push({ a, b, edge: model.whiteEdge });
    else settled.push({ a, b, w: whitePoints(g.result) });
    current = Math.max(current, g.number);
  }
  if (!swiss) {
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) if (!gone.has(field[a].fideId) && !gone.has(field[b].fideId)) for (let k = met[a * n + b]; k < config.cycles; k++) pending.push({ a, b, edge: 0 });
  }
  const toPair = swiss ? Math.max(0, config.rounds - current) : 0;

  const elo = new Float64Array(n);
  const score = new Float64Array(n);
  const colors = new Int8Array(n);
  const simMet = new Uint8Array(n * n);
  const tie = new Float64Array(n);
  const titles = new Float64Array(n);
  const tops = new Float64Array(n);
  const sums = new Float64Array(n);
  const order = Array.from({ length: n }, (_, i) => i);
  const toPlay = order.filter(i => !gone.has(field[i].fideId));
  const top = Math.min(config.spots?.n ?? PODIUM, n);
  const size = settled.length + pending.length + toPair * (n >> 1);
  const [ga, gb, gw] = [new Int16Array(size), new Int16Array(size), new Float32Array(size)];

  const half = config.kind === 'match' ? config.rounds / 2 : Infinity;
  const undrawn = { ...model, whiteEdge: 0 };
  const play = (a: number, b: number, edge: number): number => {
    const o = outcome(elo[a] - elo[b], edge === 0 ? undrawn : model);
    const x = random();
    const w = x < o.win ? 1 : x < o.win + o.draw ? 0.5 : 0;
    score[a] += w;
    score[b] += 1 - w;
    return w;
  };

  for (let s = 0; s < sims; s++) {
    for (let i = 0; i < n; i++) {
      const p = strength.get(field[i].fideId) as { mean: number; sd: number };
      elo[i] = p.mean + p.sd * gaussian(random);
    }
    score.set(base);
    let k = 0;
    const log = (a: number, b: number, w: number) => { ga[k] = a; gb[k] = b; gw[k++] = w; };
    for (const g of settled) log(g.a, g.b, g.w);
    for (const f of pending) {
      // A match stops when it is decided.
      if (score[f.a] > half || score[f.b] > half) break;
      log(f.a, f.b, play(f.a, f.b, f.edge));
    }
    if (toPair > 0) {
      colors.set(colors0);
      simMet.set(met);
      for (let r = 0; r < toPair; r++) {
        for (const [a, b] of pairSwiss(toPlay, score, field, simMet, n)) {
          const aWhite = colors[a] === colors[b] ? random() < 0.5 : colors[a] < colors[b];
          const [w, l] = aWhite ? [a, b] : [b, a];
          log(w, l, play(w, l, model.whiteEdge));
          colors[w]++;
          colors[l]--;
          simMet[a * n + b] = 1;
          simMet[b * n + a] = 1;
        }
      }
    }

    // Sonneborn-Berger in a round-robin, Buchholz in a Swiss; what is still level is drawn by lot.
    for (let i = 0; i < n; i++) tie[i] = random() * 1e-3;
    for (let g = 0; g < k; g++) {
      const [a, b, w] = [ga[g], gb[g], gw[g]];
      tie[a] += swiss ? score[b] : w * score[b];
      tie[b] += swiss ? score[a] : (1 - w) * score[a];
    }
    order.sort((a, b) => score[b] - score[a] || tie[b] - tie[a]);
    for (let i = 0; i < n; i++) sums[i] += score[i];
    let champion = order[0];
    if (config.playoff && score[order[1]] === score[order[0]]) champion = playoff(order.filter(i => score[i] === score[order[0]]), elo, random);
    titles[champion]++;
    // The winner of a playoff is first, whatever the tiebreak says.
    const rest = order.filter(i => i !== champion);
    tops[champion]++;
    for (let i = 0; i < top - 1; i++) tops[rest[i]]++;
  }
  return field
    .map((p, i) => ({ fideId: p.fideId, pTitle: titles[i] / sims, pTop: tops[i] / sims, points: Math.round(sums[i] / sims * 100) / 100 }))
    .filter(o => !swiss || o.pTop > 0)
    .sort((a, b) => b.pTitle - a.pTitle || b.pTop - a.pTop || b.points - a.points);
}

/** One of those level on points, each as likely as the strength says; fast games even the chances out by half. */
function playoff(tied: number[], elo: Float64Array, random: () => number): number {
  const weights = tied.map(i => { const e = expected((elo[i] - elo[tied[0]]) / 2); return e / (1 - e); });
  let x = random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < tied.length; i++) { x -= weights[i]; if (x <= 0) return tied[i]; }
  return tied[tied.length - 1];
}

/** The next round in outline: score groups, top half against bottom half, nobody twice. Same idea as lib/wrb/simulate. */
function pairSwiss(order: number[], score: Float64Array, field: WrbPlayer[], met: Uint8Array, n: number): [number, number][] {
  order.sort((a, b) => score[b] - score[a] || field[b].rating - field[a].rating);
  const pairs: [number, number][] = [];
  let floaters: number[] = [];
  const m = order.length;
  for (let k = 0; k < m;) {
    const group = [order[k++]];
    while (k < m && score[order[k]] === score[group[0]]) group.push(order[k++]);
    const pool = floaters.concat(group);
    floaters = [];
    const used = new Uint8Array(pool.length);
    const half = pool.length >> 1;
    const free = (i: number, j: number) => !used[j] && met[pool[i] * n + pool[j]] === 0;
    for (let i = 0; i < pool.length; i++) {
      if (used[i]) continue;
      let found = -1;
      for (let j = Math.max(half, i + 1); j < pool.length && found < 0; j++) if (free(i, j)) found = j;
      for (let j = Math.min(half, pool.length) - 1; j > i && found < 0; j--) if (free(i, j)) found = j;
      if (found < 0 && k >= m) for (let j = i + 1; j < pool.length && found < 0; j++) if (!used[j]) found = j;
      used[i] = 1;
      if (found < 0) { floaters.push(pool[i]); continue; }
      used[found] = 1;
      pairs.push([pool[i], pool[found]]);
    }
  }
  return pairs;
}
