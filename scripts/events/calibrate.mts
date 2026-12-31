/**
 * Fits the classical game model to past events: npx tsx scripts/events/calibrate.mts <file.pgn>...
 * The files are Lichess broadcasts, https://lichess.org/api/broadcast/<id>.pgn. Prints the log loss per game over a grid of
 * White's edge, draw rate and rating spread, each game forecast from the rounds before it.
 */
import { readFileSync } from 'node:fs';

import { outcome, strengths } from '@/lib/wrb/model';
import type { WrbGame, WrbPlayer } from '@/lib/wrb/types';

interface Read { players: WrbPlayer[]; games: WrbGame[] }
function read(file: string): Read {
  const players = new Map<number, WrbPlayer>();
  const games = readFileSync(file, 'utf8').split(/\n\s*\n(?=\[Event )/).flatMap((text): WrbGame[] => {
    const h = Object.fromEntries([...text.matchAll(/^\[(\w+) "(.*)"\]$/gm)].map(m => [m[1], m[2]]));
    const number = Number(/round-(\d+)/.exec(h.GameURL ?? '')?.[1]);
    const [w, b] = [Number(h.WhiteFideId), Number(h.BlackFideId)];
    if (!w || !b || !number || !['1-0', '0-1', '1/2-1/2'].includes(h.Result) || !h.WhiteElo || !h.BlackElo) return [];
    for (const [id, name, rating] of [[w, h.White, h.WhiteElo], [b, h.Black, h.BlackElo]] as const) players.set(id, { fideId: id, name, title: null, fed: '', rating: Number(rating), performance: null, official: null });
    return [{ gameId: h.GameURL, roundId: String(number), stage: 'swiss', number, board: 1, whiteId: w, blackId: b, whiteName: h.White, blackName: h.Black, result: h.Result as WrbGame['result'] }];
  });
  return { players: [...players.values()], games };
}

const events = process.argv.slice(2).map(read);
const all = events.flatMap(e => e.games);
const share = (r: string) => (100 * all.filter(g => g.result === r).length / all.length).toFixed(1);
console.log(`${all.length} games: White ${share('1-0')}%, draws ${share('1/2-1/2')}%, Black ${share('0-1')}%`);

const rows: { loss: number; whiteEdge: number; drawRate: number; ratingSd: number }[] = [];
for (const ratingSd of [30, 50, 70, 100]) {
  // The edge and the draw rate barely move the strengths, so those are worked out once.
  const model = { whiteEdge: 35, drawRate: 0.6, ratingSd };
  const seen = events.flatMap(e => {
    const last = Math.max(...e.games.map(g => g.number));
    return Array.from({ length: last }, (_, i) => i + 1).flatMap(r => {
      const s = strengths(e.players, e.games.filter(g => g.number < r), model);
      return e.games.filter(g => g.number === r).map(g => ({ g, w: s.get(g.whiteId as number)!, b: s.get(g.blackId as number)! }));
    });
  });
  for (const whiteEdge of [15, 25, 35, 45, 55]) for (const drawRate of [0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7]) {
    let loss = 0;
    for (const { g, w, b } of seen) {
      const o = outcome(w.mean - b.mean, { whiteEdge, drawRate, ratingSd });
      loss -= Math.log(Math.max(1e-6, g.result === '1-0' ? o.win : g.result === '0-1' ? 1 - o.win - o.draw : o.draw));
    }
    rows.push({ loss: loss / seen.length, whiteEdge, drawRate, ratingSd });
  }
}
for (const r of rows.sort((a, b) => a.loss - b.loss).slice(0, 6)) console.log(r.loss.toFixed(4), r);
