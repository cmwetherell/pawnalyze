/** What the simulations of an event start from, for the site's own forecasts and for a reader's "what if". Pure. */
import { counted, lateOpen, placesOpen, standIns } from './lineup';
import { eventModel } from './model';
import { progressOf } from './progress';
import type { ForecastInput } from './simulate';
import { LIVE_SEQ, type EventRecord } from './types';
import type { WhatIfGame, WhatIfStart } from './whatif';
import type { WrbGame } from '@/lib/wrb/types';

/** The state after round `seq`, or as it stands now. */
function stateAt(record: EventRecord, seq: number, done: number): WrbGame[] {
  if (seq === LIVE_SEQ) return record.games;
  // Pairings already known for the next round count for the newest state only; a round-robin has them all from the start.
  return record.games.filter(g => g.number <= seq || record.config.kind !== 'swiss' || (seq === done && g.number === seq + 1)).map(g => (g.number <= seq ? g : { ...g, result: null }));
}

/** `done`: rounds complete for everyone by now. */
export function startOf(record: EventRecord, seq: number, done: number): Omit<ForecastInput, 'sims' | 'gone'> & { gone: Set<number> } {
  const { config } = record;
  const c = counted({ ...record, games: stateAt(record, seq, done) }, seq);
  const players = lateOpen(record) ? [...c.players, ...standIns(record)] : c.players;
  const through = Math.min(seq, done);
  return { config, players: players.map(p => (through === done && c.gone.size === 0 ? p : { ...p, official: null })), games: c.games, done: through, model: eventModel(config), gone: c.gone };
}

/** The games a reader can decide. Null for a Swiss, whose pairings depend on the results, and when there is nothing left to play. */
export function whatIfOf(record: EventRecord): WhatIfStart | null {
  const { config } = record;
  const { done, over } = progressOf(record);
  if (config.kind === 'swiss' || over || (placesOpen(record) > 0 && !lateOpen(record))) return null;
  const { players, games, gone, model } = startOf(record, LIVE_SEQ, done);
  const plays = (id: number | null): id is number => id !== null && id > 0 && !gone.has(id) && players.some(p => p.fideId === id);

  const open: WhatIfGame[] = [];
  for (const g of games) if (g.result === null && plays(g.whiteId) && plays(g.blackId)) open.push({ id: g.gameId, number: g.number, a: g.whiteId, b: g.blackId, colors: true });
  // Games that no pairing says anything about yet: who meets whom is known, when and with which color is not.
  const field = players.filter(p => plays(p.fideId)).sort((x, y) => y.rating - x.rating || x.fideId - y.fideId);
  const taken = new Set(games.map(g => g.number));
  const free = config.kind === 'match' ? Array.from({ length: config.rounds }, (_, i) => i + 1).filter(n => !taken.has(n)) : [];
  let missing = 0;
  for (const [i, p] of field.entries()) for (const q of field.slice(i + 1)) {
    const met = games.filter(g => (g.whiteId === p.fideId && g.blackId === q.fideId) || (g.whiteId === q.fideId && g.blackId === p.fideId)).length;
    for (let k = met; k < config.cycles; k++, missing++) open.push({ id: `${p.fideId}-${q.fideId}-${k + 1}`, number: config.kind === 'match' ? free[k - met] ?? k + 1 : k + 1, a: p.fideId, b: q.fideId, colors: false });
  }
  if (open.length === 0) return null;
  open.sort((x, y) => x.number - y.number);
  const { kind, cycles, rounds, spots, playoff } = config;
  return { config: { kind, cycles, rounds, spots, playoff }, players, games, done, gone: [...gone], model, open, by: kind === 'match' ? 'match' : missing > 0 ? 'player' : 'round' };
}
