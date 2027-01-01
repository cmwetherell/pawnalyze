/** A reader's "what if" has to say what the site itself would say after the same results. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { SIMS, forecastEvent } from '@/lib/events/simulate';
import { startOf, whatIfOf } from '@/lib/events/start';
import { memoryStore } from '@/lib/events/store';
import { discover, syncEvents, type SyncDeps } from '@/lib/events/sync';
import { LIVE_SEQ, type EventRecord } from '@/lib/events/types';
import { inputWith, type Picks } from '@/lib/events/whatif';
import { progressOf } from '@/lib/events/progress';
import { LASTS, Replay } from './replay';

async function at(name: string, now: (s: Replay) => number): Promise<EventRecord> {
  const source = new Replay(name);
  const store = memoryStore();
  source.now = now(source);
  const deps: SyncDeps = { source, store, photos: async () => ({}), now: source.now, pause: async () => {}, stopAt: Infinity };
  await discover(deps);
  const find = async () => (await store.list()).find(e => e.config.tourId === source.fixture.tour.id) as EventRecord;
  await syncEvents([(await find()).config.slug], deps);
  return find();
}
const points = { '1-0': 1, '1/2-1/2': 0.5, '0-1': 0 } as const;
const start = (r: EventRecord) => { const w = whatIfOf(r); assert.ok(w); return w; };

test('picking the results that came gives the forecast that came', async () => {
  const [before, after] = [await at('tata-steel-masters-2026', s => s.start(9) + LASTS + 1), await at('tata-steel-masters-2026', s => s.start(10) + LASTS + 1)];
  const w = start(before);
  assert.equal(w.by, 'round');
  assert.equal(w.open.length, 4 * 7);
  const picks: Picks = Object.fromEntries(after.games.filter(g => g.number === 10 && g.result).map(g => [g.gameId, points[g.result as '1-0']]));
  assert.equal(Object.keys(picks).length, 7);
  const mine = forecastEvent(inputWith(w, picks));
  const own = forecastEvent({ ...startOf(after, LIVE_SEQ, progressOf(after).done), sims: SIMS['round-robin'] });
  for (const o of own) assert.ok(Math.abs(o.pTitle - (mine.find(m => m.fideId === o.fideId)?.pTitle ?? 0)) < 0.025, `${o.fideId}`);
});

test('without pairings every pair can be picked, once for each game', async () => {
  const record = await at('tata-steel-masters-2026', s => s.start(1) - 3_600_000);
  const bare: EventRecord = { ...record, games: [], rounds: [] };
  const w = start(bare);
  assert.equal(w.by, 'player');
  assert.equal(w.open.length, 91);
  assert.equal(start({ ...bare, config: { ...bare.config, cycles: 2, rounds: 26 } }).open.length, 182);
  const all = forecastEvent(inputWith(w, {}));
  const hero = all[all.length - 1].fideId;
  const won = forecastEvent(inputWith(w, Object.fromEntries(w.open.filter(g => g.a === hero || g.b === hero).map(g => [g.id, g.a === hero ? 1 : 0]))));
  assert.equal(won[0].fideId, hero);
  assert.equal(won[0].points, 13);
  assert.ok(won[0].pTitle > 0.99);
  // Every game is still played once.
  assert.equal(Math.round(won.reduce((a, o) => a + o.points, 0)), 91);
});

test('a match: every game left, and nothing once it is decided', async () => {
  const record = await at('world-championship-2026', s => s.start(6) + LASTS + 1);
  const w = start(record);
  assert.equal(w.by, 'match');
  assert.deepEqual(w.open.map(g => g.number), [7, 8, 9, 10, 11, 12, 13, 14]);
  const hero = w.open[0].a;
  const o = forecastEvent(inputWith(w, Object.fromEntries(w.open.map(g => [g.id, g.a === hero ? 1 : 0]))));
  assert.equal(o[0].fideId, hero);
  assert.equal(o[0].pTitle, 1);
  assert.equal(whatIfOf(await at('world-championship-2026', s => s.start(13) + LASTS + 1)), null);
});

test('a Swiss has none: its pairings follow from the results', async () => {
  assert.equal(whatIfOf(await at('grand-swiss-2025', s => s.start(3) + LASTS + 1)), null);
});
