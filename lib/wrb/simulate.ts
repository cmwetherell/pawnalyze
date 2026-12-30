/**
 * Monte Carlo forecast of a blitz championship: the rounds of the Swiss still to play, paired as the Swiss system would
 * (score groups, top half against bottom half, nobody twice), then the four-player knockout.
 */
import { KNOCKOUT_GAMES, KNOCKOUT_SIZE } from './config';
import { MODEL, type ModelParams, expected, outcome, strengths } from './model';
import { knockoutMatches, standings } from './standings';
import type { WrbGame, WrbOdds, WrbPlayer } from './types';

/** Players further down than this cannot reach the first four in any run worth counting. */
const FIELD = 120;

/** Small, fast and seeded, so the same results always give the same forecast. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gaussian(random: () => number): number {
  return Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
}

export interface ForecastInput {
  players: WrbPlayer[];
  /** Everything finished so far; Swiss games after `through` are ignored. */
  games: WrbGame[];
  /** Swiss rounds completed. */
  through: number;
  /** Swiss rounds in all. */
  rounds: number;
  sims: number;
  model?: ModelParams;
  seed?: number;
}

export function forecast({ players, games: allGames, through, rounds, sims, model = MODEL, seed = 2026 }: ForecastInput): WrbOdds[] {
  const swissOver = through >= rounds;
  const games = allGames.filter(g => g.result && (g.stage === 'swiss' ? g.number <= through : swissOver));
  const table = standings(players, allGames, through);
  const strength = strengths(players, games, model);
  const field = table.slice(0, FIELD + (Math.min(FIELD, table.length) % 2));
  const n = field.length;
  const at = new Map(field.map((s, i) => [s.fideId, i]));
  const random = rng(seed + through * 1000 + games.length);

  // What is known before the first simulated round.
  const base = Float64Array.from(field, s => s.points);
  const met = new Uint8Array(n * n);
  const colors0 = new Int8Array(n);
  /** Buchholz: opponents in the field by index; the others with the score they are likely to end on. */
  const opponents: number[][] = field.map(() => []);
  const outside: number[][] = field.map(() => []);
  const left = rounds - through;
  const rowOf = new Map(table.map(s => [s.fideId, s]));
  for (const g of games) {
    if (g.stage !== 'swiss' || g.whiteId === null || g.blackId === null) continue;
    for (const [me, opp, white] of [[g.whiteId, g.blackId, 1], [g.blackId, g.whiteId, -1]] as const) {
      const i = at.get(me);
      if (i === undefined) continue;
      colors0[i] += white;
      const j = at.get(opp);
      if (j !== undefined) { met[i * n + j] = 1; opponents[i].push(j); } else outside[i].push((rowOf.get(opp)?.points ?? 0) + left / 2);
    }
  }

  const top4 = new Uint32Array(n);
  const finals = new Uint32Array(n);
  const titles = new Uint32Array(n);
  const known = swissOver ? knockoutMatches(games) : [];

  // The semifinals as they stand on the boards, once they do: [1, 2, 3, 4] with 1 against 4 and 2 against 3.
  const semis = knockoutMatches(allGames).filter(m => m.stage === 'semi').map(m => m.players.map(id => at.get(id)));
  const drawn = swissOver && semis.length === 2 && semis.flat().every(i => i !== undefined)
    ? [semis[0][0], semis[1][0], semis[1][1], semis[0][1]] as number[]
    : null;

  const elo = new Float64Array(n);
  const score = new Float64Array(n);
  const colors = new Int8Array(n);
  const simMet = new Uint8Array(n * n);
  const simOpp = new Int16Array(n * Math.max(1, left));

  const playMatch = (stage: 'semi' | 'final', a: number, b: number): number => {
    const ids = [field[a].fideId, field[b].fideId];
    const m = known.find(k => k.stage === stage && k.players.includes(ids[0]) && k.players.includes(ids[1]));
    if (m?.winner) return m.winner === ids[0] ? a : b;
    let [sa, sb] = m ? (m.players[0] === ids[0] ? m.score : [m.score[1], m.score[0]]) : [0, 0];
    const played = m ? m.games.filter(g => g.result && g.number <= KNOCKOUT_GAMES).length : 0;
    const first = m ? m.games[0].whiteId === ids[0] : true;
    for (let g = played; g < KNOCKOUT_GAMES; g++) {
      const aWhite = (g % 2 === 0) === first;
      const o = outcome(aWhite ? elo[a] - elo[b] : elo[b] - elo[a], model);
      const r = random();
      const w = r < o.win ? 1 : r < o.win + o.draw ? 0.5 : 0;
      sa += aWhite ? w : 1 - w;
      sb += aWhite ? 1 - w : w;
    }
    if (sa !== sb) return sa > sb ? a : b;
    return random() < expected(elo[a] - elo[b]) ? a : b;
  };

  const order = Array.from({ length: n }, (_, i) => i);
  for (let s = 0; s < sims; s++) {
    for (let i = 0; i < n; i++) {
      const p = strength.get(field[i].fideId) as { mean: number; sd: number };
      elo[i] = p.mean + p.sd * gaussian(random);
    }
    score.set(base);
    colors.set(colors0);
    if (left > 0) simMet.set(met);

    for (let r = 0; r < left; r++) {
      order.sort((a, b) => score[b] - score[a] || field[b].player.rating - field[a].player.rating);
      let floaters: number[] = [];
      let k = 0;
      const pair = (a: number, b: number) => {
        const aWhite = colors[a] === colors[b] ? random() < 0.5 : colors[a] < colors[b];
        const [w, l] = aWhite ? [a, b] : [b, a];
        const o = outcome(elo[w] - elo[l], model);
        const x = random();
        const pts = x < o.win ? 1 : x < o.win + o.draw ? 0.5 : 0;
        score[w] += pts;
        score[l] += 1 - pts;
        colors[w]++;
        colors[l]--;
        simMet[a * n + b] = 1;
        simMet[b * n + a] = 1;
        simOpp[a * left + r] = b;
        simOpp[b * left + r] = a;
      };
      // Points are changed while pairing, so the groups are cut from this round's opening scores first.
      const groups: number[][] = [];
      while (k < n) {
        const g = [order[k++]];
        while (k < n && score[order[k]] === score[g[0]]) g.push(order[k++]);
        groups.push(g);
      }
      groups.forEach((group, gi) => {
        const pool = floaters.concat(group);
        floaters = [];
        const lastGroup = gi === groups.length - 1;
        const used = new Uint8Array(pool.length);
        const half = pool.length >> 1;
        for (let i = 0; i < pool.length; i++) {
          if (used[i]) continue;
          let found = -1;
          for (let j = Math.max(half, i + 1); j < pool.length && found < 0; j++) if (!used[j] && !simMet[pool[i] * n + pool[j]]) found = j;
          for (let j = Math.min(half, pool.length) - 1; j > i && found < 0; j--) if (!used[j] && !simMet[pool[i] * n + pool[j]]) found = j;
          if (found < 0 && lastGroup) for (let j = i + 1; j < pool.length && found < 0; j++) if (!used[j]) found = j;
          used[i] = 1;
          if (found < 0) { floaters.push(pool[i]); continue; }
          used[found] = 1;
          pair(pool[i], pool[found]);
        }
      });
    }

    // The first four, ties by Buchholz Cut 1 and Buchholz.
    let seeds: number[];
    if (drawn) seeds = drawn;
    else if (left === 0) seeds = [0, 1, 2, 3];
    else {
      order.sort((a, b) => score[b] - score[a]);
      const cut = score[order[KNOCKOUT_SIZE - 1]];
      const tied = order.filter(i => score[i] >= cut).map(i => {
        let sum = 0;
        let low = Infinity;
        const add = (v: number) => { sum += v; if (v < low) low = v; };
        for (const j of opponents[i]) add(score[j]);
        for (const v of outside[i]) add(v);
        for (let r = 0; r < left; r++) add(score[simOpp[i * left + r]]);
        return { i, cut1: sum - low, sum };
      });
      seeds = tied.sort((a, b) => score[b.i] - score[a.i] || b.cut1 - a.cut1 || b.sum - a.sum).slice(0, KNOCKOUT_SIZE).map(t => t.i);
    }
    for (const i of seeds) top4[i]++;
    const f1 = playMatch('semi', seeds[0], seeds[3]);
    const f2 = playMatch('semi', seeds[1], seeds[2]);
    finals[f1]++;
    finals[f2]++;
    titles[playMatch('final', f1, f2)]++;
  }

  return field
    .map((s, i) => ({ fideId: s.fideId, pTop4: top4[i] / sims, pFinal: finals[i] / sims, pTitle: titles[i] / sims }))
    .filter(o => o.pTop4 > 0)
    .sort((a, b) => b.pTitle - a.pTitle || b.pTop4 - a.pTop4);
}
