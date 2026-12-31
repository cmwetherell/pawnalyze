/** Late changes of a lineup, each on a past event that is played again with the change in it. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { problemsOf } from '@/lib/events/checks';
import { counted, formerPlayer, lineupNotes, placesOpen } from '@/lib/events/lineup';
import { favorites, latestForecast, progressOf } from '@/lib/events/progress';
import { WITHDRAWN } from '@/lib/events/series';
import { memoryStore } from '@/lib/events/store';
import { discover, syncEvents, type SyncDeps } from '@/lib/events/sync';
import type { EventRecord } from '@/lib/events/types';
import { Replay } from './replay';

const HOUR = 3_600_000;
const NEW = 999_001;
type Row = Replay['fixture']['players'][number];

async function setUp(name: string) {
  const source = new Replay(name);
  const store = memoryStore();
  const deps = (): SyncDeps => ({ source, store, photos: async () => ({}), now: source.now, pause: async () => {}, stopAt: Infinity });
  const only = async () => (await store.list()).find(e => e.config.tourId === source.fixture.tour.id) as EventRecord;
  const top = [...source.fixture.players].sort((a, b) => (b[4] ?? 0) - (a[4] ?? 0))[0];
  const look = async (at: number) => {
    source.now = at;
    const report = (await discover(deps())).find(r => r.slug.startsWith(name.slice(0, 10)) && r.slug.endsWith(name.slice(-4)));
    const e = await only();
    return { e, report, f: await store.forecasts(e.config.slug) };
  };
  const sync = async (at: number) => { source.now = at; const slug = (await only()).config.slug; await syncEvents([slug], deps()); const e = await only(); return { e, f: await store.forecasts(slug) }; };
  return { source, store, deps, only, top, look, sync, errors: (r: { e: EventRecord; f: Awaited<ReturnType<typeof store.forecasts>> }) => problemsOf(r.e, r.f, source.now).filter(p => p.level === 'error').map(p => p.text) };
}
const RR = 'tata-steel-masters-2026';
const newcomer: Row = [NEW, 'New, Player', 'GM', 'NED', 2650, null, null];
const swapGames = (s: Replay, out: number) => { s.fixture.games = s.fixture.games.map(g => [g[0], g[1], g[2], g[3] === out ? NEW : g[3], g[4] === out ? NEW : g[4], g[5]]); };
const isWhole = (f: { odds: { pTitle: number }[] } | null) => assert.ok(Math.abs((f?.odds.reduce((a, o) => a + o.pTitle, 0) ?? 0) - 1) < 1e-9);

test('a player is replaced before round 1', async () => {
  const { source, top, look, errors } = await setUp(RR);
  const before = await look(source.start(1) - 30 * HOUR);
  assert.equal(before.report?.lookAgain, source.now + 3 * HOUR, 'in the last two days the field is compared every three hours');
  source.fixture.players[source.fixture.players.indexOf(top)] = newcomer;
  swapGames(source, top[0]);
  const after = await look(source.start(1) - 27 * HOUR);
  assert.equal(after.e.players.length, 14);
  assert.notEqual(after.f[0].basis, before.f[0].basis);
  assert.ok(after.f[0].odds.some(o => o.fideId === NEW) && !after.f[0].odds.some(o => o.fideId === top[0]));
  const [note] = lineupNotes(after.e);
  assert.match(note.text, /^Player New replaces .+\.$/);
  assert.deepEqual([note.outs, note.ins[0].fideId], [[top[0]], NEW]);
  assert.equal(formerPlayer(after.e, top[0])?.in?.fideId, NEW);
  assert.deepEqual(errors(after), []);
  // The next look says it once, and changes nothing.
  const again = await look(source.start(1) - 24 * HOUR);
  assert.equal(lineupNotes(again.e).length, 1);
  assert.deepEqual([again.report?.changed, again.report?.forecasts], [false, []]);
  // Back in the lineup: as if nothing had been.
  source.fixture.players[source.fixture.players.indexOf(newcomer)] = top;
  source.fixture.games = new Replay(RR).fixture.games;
  const back = await look(source.start(1) - 21 * HOUR);
  assert.equal(lineupNotes(back.e).length, 0);
  assert.equal(back.f[0].basis, before.f[0].basis);
});

test('the replacement shows up minutes before round 1', async () => {
  const { source, top, look, sync, errors } = await setUp(RR);
  await look(source.start(1) - 30 * HOUR);
  source.fixture.players[source.fixture.players.indexOf(top)] = newcomer;
  swapGames(source, top[0]);
  const r = await sync(source.start(1) - 0.25 * HOUR);
  assert.ok(r.e.players.some(p => p.fideId === NEW) && lineupNotes(r.e).length === 1);
  assert.deepEqual(errors(r), []);
});

test('Lichess lists the old player and the new one', async () => {
  const { source, top, look, errors } = await setUp(RR);
  const before = await look(source.start(1) - 40 * HOUR);
  source.fixture.players.push(newcomer);
  // The pairings still name the old one, who plays.
  const old = await look(source.start(1) - 37 * HOUR);
  assert.deepEqual([old.e.players.length, old.f[0].basis], [14, before.f[0].basis]);
  // Then they name the new one.
  const { games } = source.fixture;
  swapGames(source, top[0]);
  const next = await look(source.start(1) - 34 * HOUR);
  assert.ok(next.e.players.length === 14 && !next.e.players.some(p => p.fideId === top[0]));
  assert.deepEqual(errors(next), []);
  // Without pairings nothing tells: the field stays, and the status page says so.
  source.fixture.games = [];
  source.fixture.players.push([NEW + 1, 'Other, Player', 'GM', 'NED', 2600, null, null]);
  const unclear = await look(source.start(1) - 31 * HOUR);
  assert.equal(unclear.e.players.length, 14);
  assert.match(errors(unclear).join(), /lists 16 players/);
  source.fixture.games = games;
});

test('a place is empty before round 1, then somebody takes it', async () => {
  const { source, top, look, errors } = await setUp(RR);
  await look(source.start(1) - 40 * HOUR);
  const { players, games } = source.fixture;
  source.fixture.players = players.filter(p => p !== top);
  source.fixture.games = games.filter(g => g[3] !== top[0] && g[4] !== top[0]);
  const empty = await look(source.start(1) - 37 * HOUR);
  assert.deepEqual([empty.e.players.length, placesOpen(empty.e), empty.f[0].odds.length], [13, 1, 14]);
  isWhole(empty.f[0]);
  assert.ok(favorites(empty.f[0]).length === 13);
  assert.match(lineupNotes(empty.e)[0].text, /is no longer in the lineup\.$/);
  assert.deepEqual(errors(empty), []);
  source.fixture.players = players.map(p => (p === top ? newcomer : p));
  source.fixture.games = games;
  swapGames(source, top[0]);
  const full = await look(source.start(1) - 34 * HOUR);
  assert.equal(placesOpen(full.e), 0);
  assert.deepEqual(lineupNotes(full.e).map(n => n.text.startsWith('Player New replaces')), [true]);
  // Half of the list missing is a list being edited.
  source.fixture.players = source.fixture.players.slice(0, 7);
  assert.equal((await look(source.start(1) - 31 * HOUR)).e.players.length, 14);
});

/** The later games of a player go away, or stay without a result. */
const leaves = (s: Replay, id: number, after: number, how: 'gone' | 'null') => {
  const theirs = (g: Replay['fixture']['games'][number]) => g[1] > after && (g[3] === id || g[4] === id);
  s.fixture.games = how === 'gone' ? s.fixture.games.filter(g => !theirs(g)) : s.fixture.games.map(g => (theirs(g) ? [g[0], g[1], g[2], g[3], g[4], null] : g));
};

for (const how of ['gone', 'null'] as const) {
  test(`a withdrawal after 5 of 13 rounds: nothing counts (games ${how})`, async () => {
    const { source, top, look, sync, errors } = await setUp(RR);
    const id = top[0];
    await look(source.start(5) + 6 * HOUR);
    leaves(source, id, 5, how);
    const one = await sync(source.start(6) + 6 * HOUR);
    assert.equal(lineupNotes(one.e).length, 0, 'one round away can be an illness');
    const r = await sync(source.start(7) + 6 * HOUR);
    assert.match(lineupNotes(r.e)[0].text, /has not played since round 5\. With fewer than half/);
    assert.deepEqual([...counted(r.e).void], [id]);
    const latest = latestForecast(r.f);
    assert.equal(latest?.seq, 7);
    isWhole(latest);
    assert.ok(!latest?.odds.some(o => o.fideId === id));
    assert.ok(r.f.find(f => f.seq === 5)?.odds.some(o => o.fideId === id), 'earlier odds stay as they were');
    const p = progressOf(r.e);
    assert.deepEqual([p.done, p.table.at(-1)?.fideId, p.table.length], [7, id, 14]);
    // Whoever met this player loses what the game brought.
    const won = r.e.games.find(g => g.number <= 5 && (g.whiteId === id || g.blackId === id) && g.result) as EventRecord['games'][number];
    const opp = (won.whiteId === id ? won.blackId : won.whiteId) as number;
    const own = r.e.games.filter(g => g.number <= 7 && g.result && g !== won && (g.whiteId === opp || g.blackId === opp));
    assert.equal(p.table.find(s => s.fideId === opp)?.points, own.reduce((a, g) => a + (g.result === '1/2-1/2' ? 0.5 : (g.result === '1-0') === (g.whiteId === opp) ? 1 : 0), 0));
    assert.deepEqual(errors(r), []);
    // Off Lichess's list: the page and the games stay.
    source.fixture.players = source.fixture.players.filter(x => x !== top);
    const end = await sync(source.start(13) + 6 * HOUR);
    assert.ok(end.e.players.some(x => x.fideId === id));
    assert.deepEqual([progressOf(end.e).over, errors(end)], [true, []]);
  });
}

test('a withdrawal after 8 of 13 rounds: all counts, and the opponents left get a point', async () => {
  const { source, top, look, sync, errors } = await setUp(RR);
  const id = top[0];
  await look(source.start(8) + 6 * HOUR);
  const later = source.fixture.games.filter(g => g[1] > 8 && (g[3] === id || g[4] === id));
  leaves(source, id, 8, 'gone');
  const r = await sync(source.start(10) + 6 * HOUR);
  assert.match(lineupNotes(r.e)[0].text, /since round 8\. The opponents left get a point each\.$/);
  const c = counted(r.e);
  assert.equal(c.void.size, 0);
  const given = c.games.filter(g => g.gameId === '');
  assert.deepEqual(given.map(g => [g.number, g.whiteId]).sort(), later.map(g => [g[1], g[3] === id ? g[4] : g[3]]).sort());
  const { table, done } = progressOf(r.e);
  assert.equal(done, 10);
  // Seven points a round, the gifts among them.
  assert.equal(table.reduce((a, s) => a + s.points, 0), 70);
  assert.deepEqual(errors(r), []);
  const end = await sync(source.start(13) + 6 * HOUR);
  assert.equal(progressOf(end.e).table.reduce((a, s) => a + s.points, 0), 91);
  assert.deepEqual([progressOf(end.e).over, errors(end)], [true, []]);
});

test('what the organizer says goes before what Lichess shows', async t => {
  const { source, top, look, sync } = await setUp(RR);
  const id = top[0];
  const { config: { slug } } = (await look(source.start(5) + 6 * HOUR)).e;
  t.after(() => { delete WITHDRAWN[slug]; });
  leaves(source, id, 5, 'gone');
  WITHDRAWN[slug] = [{ fideId: id, after: 5 }];
  const sure = await sync(source.start(5) + 7 * HOUR);
  assert.match(lineupNotes(sure.e)[0].text, /withdrew after round 5\./);
  assert.ok(!latestForecast(sure.f)?.odds.some(o => o.fideId === id));
  WITHDRAWN[slug] = [{ fideId: id, after: null }];
  const stays = await setUp(RR);
  await stays.look(source.start(5) + 6 * HOUR);
  leaves(stays.source, id, 5, 'gone');
  assert.equal(lineupNotes((await stays.sync(source.start(8) + 6 * HOUR)).e).length, 0);
});

test('a player who comes back was never gone', async () => {
  const { source, top, look, sync } = await setUp(RR);
  const { games } = source.fixture;
  await look(source.start(5) + 6 * HOUR);
  leaves(source, top[0], 5, 'null');
  assert.equal(lineupNotes((await sync(source.start(7) + 6 * HOUR)).e).length, 1);
  source.fixture.games = source.fixture.games.map(g => (g[1] > 7 ? games.find(x => x[0] === g[0]) as typeof g : g));
  assert.equal(lineupNotes((await sync(source.start(8) + 6 * HOUR)).e).length, 0);
});

test('a withdrawal from a Swiss: the results count, and nobody is paired with the player', async () => {
  const { source, top, look, sync, errors } = await setUp('grand-swiss-2025');
  const id = top[0];
  await look(source.start(5) + 6 * HOUR);
  const at5 = progressOf((await sync(source.start(5) + 6.5 * HOUR)).e).table.find(s => s.fideId === id)?.points as number;
  leaves(source, id, 5, 'gone');
  const r = await sync(source.start(7) + 6 * HOUR);
  assert.match(lineupNotes(r.e)[0].text, /has not played since round 5\.$/);
  const mine = latestForecast(r.f)?.odds.find(o => o.fideId === id);
  assert.ok(Math.abs((mine?.points ?? at5) - at5) < 1e-6, 'no more points in any simulation');
  assert.ok((mine?.pTitle ?? 0) < 0.001);
  isWhole(latestForecast(r.f));
  assert.deepEqual(errors(r), []);
});

test('a match that is broken off has the winner named by hand', async () => {
  const { source, look } = await setUp('world-championship-2026');
  const { e } = await look(source.start(5) + 6 * HOUR);
  const winner = e.players[1].fideId;
  const p = progressOf({ ...e, config: { ...e.config, winner } });
  assert.deepEqual([p.over, p.winner, p.table[0].fideId], [true, winner, winner]);
});
