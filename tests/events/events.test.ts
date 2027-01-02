/** npm test. Past events played again through the same code that runs live, plus the rules that pick events. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { problemsOf, ratingProblems } from '@/lib/events/checks';
import { classify, eventName, isCandidate, isElite, isMatch, isSlug, slugOf } from '@/lib/events/eligibility';
import { photoOf } from '@/lib/events/photos';
import { placesOpen } from '@/lib/events/lineup';
import { latestForecast, progressOf } from '@/lib/events/progress';
import { LIST_MONTH } from '@/lib/events/ratings';
import { dueNow, windowsOf } from '@/lib/events/schedule';
import { ANNOUNCED } from '@/lib/events/series';
import { memoryStore } from '@/lib/events/store';
import { discover, nextLook, syncEvents, type SyncDeps } from '@/lib/events/sync';
import { LIVE_SEQ, type EventRecord } from '@/lib/events/types';
import type { PublishedList } from '@/lib/ratings/fide';
import { Replay } from './replay';

const HOUR = 3_600_000;
const tour = (name: string, format: string, more = {}) => ({ id: 'abcdefgh', name, tier: 5, info: { format, location: 'Somewhere', fideTC: 'standard', ...more }, dates: [Date.UTC(2027, 0, 16), Date.UTC(2027, 0, 31)] });

function setUp(name: string) {
  const source = new Replay(name);
  const store = memoryStore();
  const deps = (): SyncDeps => ({ source, store, photos: async () => ({}), now: source.now, pause: async () => {}, stopAt: Infinity });
  const only = async () => (await store.list()).find(e => e.config.tourId === source.fixture.tour.id) as EventRecord;
  return { source, store, deps, only };
}

test('which broadcasts are looked at', () => {
  assert.ok(isCandidate(tour('Tata Steel Chess 2027 | Masters', '14-player round-robin')));
  assert.ok(!isCandidate(tour('German Bundesliga 2026/27 (Schachbundesliga)', '16-team round-robin')));
  assert.ok(!isCandidate(tour('Titled Cup', '9-round Swiss', { location: 'chess.com' })));
  assert.ok(!isCandidate(tour('World Junior Championship 2027 | Open', '11-round Swiss')));
  assert.ok(!isCandidate({ ...tour('Local Open', '9-round Swiss'), tier: 3 }));
});

test('which fields are elite', () => {
  assert.ok(isElite('Prague Masters', [2750, 2710, 2700, 2650]));
  assert.ok(!isElite('Prague Challengers', [2700, 2690, 2640]));
  assert.ok(isElite('Cairns Cup | Women', [2550, 2520, 2500]));
  assert.ok(isElite('FIDE Women’s Grand Swiss 2027', []));
});

test('names, formats and rounds', () => {
  assert.equal(eventName('Tata Steel Chess 2027 | Masters'), 'Tata Steel Chess Masters 2027');
  assert.equal(eventName('FIDE Grand Swiss 2027 | Open'), 'Grand Swiss 2027');
  assert.equal(slugOf('Women’s Grand Swiss 2027'), 'womens-grand-swiss-2027');
  for (const a of ANNOUNCED) assert.ok(isSlug(a.config.slug));
  assert.ok(isSlug(slugOf('Women’s Grand Swiss 2027')) && isSlug(slugOf(`${'Long name '.repeat(12)}2027`)));
  assert.ok(!isSlug('wp-login.php') && !isSlug('chess-olympiad'));
  const rr = classify(tour('Tata Steel India Rapid & Blitz 2027 | Blitz Women', '10-player double round-robin', { fideTC: 'blitz' }), { rounds: 18, players: 10 });
  assert.deepEqual([rr.state, rr.config.rounds, rr.config.cycles, rr.config.section, rr.config.clock], ['published', 18, 2, 'women', 'blitz']);
  assert.equal(classify(tour('FIDE World Cup 2027', 'Knockout'), { rounds: 8, players: 206 }).state, 'needs-work');
  assert.equal(classify(tour('Norway Chess 2027', '6-player double round-robin'), { rounds: 10, players: 6 }).state, 'needs-work');
  assert.equal(classify(tour('Some Masters', '8-player round-robin + knockout'), { rounds: 7, players: 8 }).state, 'needs-work');
  assert.deepEqual(classify(tour('FIDE Grand Swiss 2027 | Open', '11-round Swiss'), { rounds: 11, players: 116 }).config.spots?.n, 2);
});

test('when an event is read', () => {
  const start = Date.UTC(2027, 0, 16, 13);
  const w = windowsOf('x', 'blitz', [{ number: 1, startsAt: new Date(start).toISOString(), status: 'scheduled' }, { number: 2, startsAt: null, status: 'scheduled' }]);
  assert.deepEqual(dueNow(w, start - HOUR), []);
  assert.deepEqual(dueNow(w, start), ['x']);
  assert.deepEqual(dueNow(w, start + 2.5 * HOUR), ['x']);
  assert.deepEqual(dueNow(w, start + 4 * HOUR), []);
  // A classical round is read in every second pass of the job.
  const c = windowsOf('x', 'classical', [{ number: 1, startsAt: new Date(start).toISOString(), status: 'live' }]);
  assert.equal([0, 3, 6, 9].filter(m => dueNow(c, start + m * 60_000).length).length, 2);
});

test('only free photos with everything a credit needs', () => {
  const page = (license: string, artist?: string) => ({ title: 'File:A b.jpg', imageinfo: [{ thumburl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/A_b.jpg/960px-A_b.jpg?utm_source=x', descriptionurl: 'https://commons.wikimedia.org/wiki/File:A_b.jpg', extmetadata: { LicenseShortName: { value: license }, LicenseUrl: { value: 'https://creativecommons.org/licenses/by/4.0' }, ...(artist && { Artist: { value: artist } }) } }] });
  assert.equal(photoOf(page('CC BY 4.0', '<a href="//x">Jo &amp; Co</a>'), 'A')?.author, 'Jo & Co');
  assert.equal(photoOf(page('CC BY 4.0'), 'A'), null);
  assert.equal(photoOf(page('CC BY-NC 4.0', 'Jo'), 'A'), null);
  assert.equal(photoOf(page('Fair use', 'Jo'), 'A'), null);
});

test('announced events have a page before Lichess lists them', async () => {
  const { source, store, deps } = setUp('tata-steel-masters-2026');
  source.now = Date.UTC(2026, 11, 31);
  await discover(deps());
  for (const a of ANNOUNCED) {
    const e = await store.get(a.config.slug) as EventRecord;
    assert.equal(e.state, 'published');
    const open = placesOpen(e);
    assert.equal(e.config.kind === 'round-robin' && (e.players.length + open - 1) * e.config.cycles, e.config.rounds);
    assert.equal(isSlug(a.config.slug) && a.config.slug, slugOf(a.config.name));
    assert.equal(new Set(e.players.map(p => p.fideId)).size, e.players.length);
    const [f] = await store.forecasts(a.config.slug);
    if (open > 0) { assert.equal(f, undefined); assert.deepEqual(problemsOf(e, [], source.now).filter(p => p.level === 'error'), []); continue; }
    assert.ok(Math.abs(f.odds.reduce((s, o) => s + o.pTitle, 0) - 1) < 1e-9);
    assert.deepEqual(problemsOf(e, [f], source.now).filter(p => p.level === 'error'), []);
  }
});

// The title match was over after 13 of its 14 games.
for (const [name, winner, rounds, planned] of [['tata-steel-masters-2026', 14204118, 13, 13], ['grand-swiss-2025', null, 11, 11], ['world-championship-2026', 14205483, 13, 14]] as const) {
  test(`${name}, played again`, async () => {
    const { source, store, deps, only } = setUp(name);
    source.now = source.start(1) - 24 * HOUR;
    await discover(deps());
    let e = await only();
    assert.equal(e.state, 'published', e.reason ?? '');
    assert.equal(e.config.rounds, planned);
    // Three rounds with every stage of a live one, the others at their end only.
    for (let r = 1; r <= rounds; r++) {
      const stages = [1, 2, rounds].includes(r) ? [0.1, 2.5, 4.5, 5.1] : [5.1];
      for (const h of stages) {
        source.now = source.start(r) + h * HOUR;
        // Whatever the last stage changed, the job would have come by at this moment.
        const [report] = await syncEvents([e.config.slug], deps());
        e = await only();
        const f = await store.forecasts(e.config.slug);
        const latest = latestForecast(f);
        assert.equal(e.error, null);
        assert.deepEqual(problemsOf(e, f, source.now).filter(p => p.level === 'error'), [], `round ${r}, hour ${h}`);
        assert.equal(progressOf(e).done, h > 5 ? r : r - 1);
        // One game a round leaves nothing between its start and its end.
        const partial = e.config.kind !== 'match' && (h === 2.5 || h === 4.5);
        assert.equal(latest?.seq, partial ? LIVE_SEQ : h > 5 ? r : r - 1, `round ${r}, hour ${h}: ${report.notes.join()}`);
      }
      // Nothing new, nothing made again.
      assert.deepEqual((await syncEvents([e.config.slug], deps()))[0].forecasts, []);
    }
    const p = progressOf(e);
    assert.ok(p.over);
    assert.equal(p.winner !== null, true);
    if (winner) assert.equal(p.winner, winner);
    assert.deepEqual((await store.forecasts(e.config.slug)).map(f => f.seq), Array.from({ length: rounds + 1 }, (_, i) => i));
    const last = latestForecast(await store.forecasts(e.config.slug));
    assert.equal(last?.odds.find(o => o.fideId === p.winner)?.pTitle, 1);
    // The final points are the ones Lichess recorded.
    for (const [id, who, , , , score] of source.fixture.players) assert.equal(p.table.find(s => s.fideId === id)?.points, score, who);
  });
}

test('a tie with a playoff waits for the winner', async () => {
  const { source, store, deps, only } = setUp('tata-steel-masters-2026');
  // The winner's last win becomes a draw, which leaves two level.
  const g = source.fixture.games.filter(x => x[3] === 14204118 || x[4] === 14204118).filter(x => x[5] !== '1/2-1/2').at(-1) as (typeof source.fixture.games)[number];
  g[5] = '1/2-1/2';
  source.now = source.start(13) + 6 * HOUR;
  await discover(deps());
  const e = await only();
  const p = progressOf(e);
  assert.equal(p.tied.length, 2);
  assert.equal(p.winner, null);
  assert.ok(problemsOf(e, await store.forecasts(e.config.slug), source.now).some(x => x.level === 'todo' && x.text.startsWith('level for first')));
  assert.equal(progressOf({ ...e, config: { ...e.config, winner: p.tied[1] } }).table[0].fideId, p.tied[1]);
});

test('which matches count', () => {
  const elite = (name: string, format: string, ratings: number[]) => { const t = tour(name, format); const m = isMatch(t, ratings.length); return isElite(name, ratings, m); };
  assert.ok(elite('Hans Niemann vs Ian Nepomniachtchi', '8-game Match', [2742, 2729]));
  assert.ok(elite('Clash of Generations', '6-Game Match', [2717, 2660]));
  assert.ok(!elite('Felix Blohberger vs David Navara', '', [2500, 2660]));
  assert.ok(elite('Women’s Duel', '4-game match', [2560, 2510]));
  // Two names of a longer list are not a match.
  assert.ok(!elite('Some Masters', '10-player round-robin', [2750, 2740]));
  assert.ok(!isMatch(tour('Some Masters', '10-player round-robin'), 2));
  assert.ok(!isCandidate(tour('USA vs Uzbekistan', 'Scheveningen Team Match')));
  assert.ok(!isCandidate(tour('Carlsen vs Nakamura', '12-game match', { location: 'chess.com' })));
  const title = classify(tour('FIDE Women\'s World Championship 2027', 'GM Ju Wenjun vs. GM Lei Tingjie', { tc: '12-game match' }), { rounds: 0, players: 2 });
  assert.deepEqual([title.state, title.config.kind, title.config.rounds, title.config.section], ['published', 'match', 12, 'women']);
  const open = classify(tour('FIDE World Chess Championship 2028', 'Match'), { rounds: 3, players: 2 });
  assert.deepEqual([open.state, open.config.rounds], ['published', 14]);
  assert.equal(classify(tour('FIDE World Cup 2027', '206-player knockout'), { rounds: 8, players: 206 }).state, 'needs-work');
  assert.equal(classify(tour('A vs B', '4-game match'), { rounds: 4, players: 2 }).config.slug, 'a-vs-b-2027');
});

test('a duel nobody announced, which ends level', async () => {
  const { source, store, deps, only } = setUp('niemann-nepomniachtchi-2026');
  const known = source.field.bind(source);
  // Lichess has the players only once the first pairing is up.
  source.field = async () => (source.now < source.start(1) ? [] : known());
  source.now = source.start(1) - 5 * HOUR;
  const first = await discover(deps());
  assert.ok(!(await store.list()).some(e => e.config.tourId));
  assert.equal(nextLook(first.filter(r => r.slug !== 'ratings'), source.now), source.start(1) + 0.75 * HOUR);
  source.now = nextLook(first.filter(r => r.slug !== 'ratings'), source.now);
  await discover(deps());
  assert.equal((await only()).state, 'published');
  source.now = source.start(8) + 6 * HOUR;
  await syncEvents([(await only()).config.slug], deps());
  const p = progressOf(await only());
  assert.deepEqual([p.over, p.winner, p.tied.length, p.table[0].points], [true, null, 2, 4]);
});

test('a player seen once has a photo at the next event', async () => {
  const { source, store, deps, only } = setUp('world-championship-2026');
  const photo = photoOf({ title: 'File:A.jpg', imageinfo: [{ thumburl: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/A.jpg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:A.jpg', extmetadata: { LicenseShortName: { value: 'CC0' } } }] }, 'A');
  assert.ok(photo);
  await store.putPhotos({ 46616543: photo });
  const asked: number[] = [];
  source.now = source.start(1) + HOUR;
  await discover({ ...deps(), photos: async ps => { asked.push(...ps.map(p => p.fideId)); return {}; } });
  assert.ok(asked.includes(14205483) && !asked.includes(46616543));
  assert.ok((await only()).photos[46616543]);
});

test('announced players start with the ratings of the newest list', async () => {
  const { source, store, deps } = setUp('tata-steel-masters-2026');
  const rating = async (slug: string) => (await store.get(slug))?.players[0].rating;
  let list = 2700;
  source.rating = async () => ({ title: 'GM', classical: list, rapid: list - 50, blitz: null });
  const all = async () => { for (let i = 0; i < 4; i++) await discover(deps()); };
  source.now = Date.UTC(2026, 11, 31);
  // One pass does not ask for everyone, and comes back soon.
  assert.ok(nextLook(await discover(deps()), source.now) < source.now + HOUR);
  await all();
  assert.equal(await rating('prague-masters-2027'), 2700);
  assert.equal(await rating('tata-steel-india-rapid-2027'), 2650);
  assert.equal(await rating('tata-steel-india-blitz-2027'), 2788);
  const before = (await store.forecasts('tata-steel-masters-2027'))[0].basis;
  source.asked = 0;
  await discover(deps());
  assert.ok(source.asked < 5, 'read once a list');
  list = 2720;
  source.now = Date.UTC(2027, 0, 4, 6);
  await all();
  assert.equal(await rating('tata-steel-masters-2027'), 2720);
  assert.notEqual((await store.forecasts('tata-steel-masters-2027'))[0].basis, before);
  // An event that has begun keeps the ratings it began with.
  list = 2600;
  source.now = Date.UTC(2027, 1, 4, 6);
  await all();
  assert.equal(await rating('tata-steel-masters-2027'), 2720);
  assert.equal(await rating('prague-masters-2027'), 2600);
  // Refused by Lichess: the ratings stay, and so do the pages.
  source.rating = async () => { throw new Error('HTTP 429 from /'); };
  source.now = Date.UTC(2027, 1, 5);
  await discover(deps());
  assert.equal(await rating('prague-masters-2027'), 2600);
});

/** A published list in which everybody announced has the same ratings. */
const listOf = (month: string, rating: number, ids = ANNOUNCED.flatMap(a => a.field.map(f => f.fideId))): PublishedList => ({
  v: 1, month, modified: `${month}-01T00:00:00Z`, rows: { classical: 580_000, rapid: 500_000, blitz: 330_000 }, players: Object.fromEntries(ids.map(id => [id, ['GM', rating, rating, rating]])),
});

test('the list of the month comes before Lichess, and corrections to it are taken over', async () => {
  const { source, store, deps } = setUp('tata-steel-masters-2026');
  const rating = async () => (await store.get('prague-masters-2027'))?.players[0].rating;
  const asked: number[] = [];
  source.rating = async (id?: number) => { asked.push(id ?? 0); return { title: 'GM', classical: 2650, rapid: 2650, blitz: 2650 }; };
  // Lichess answered first, with an old list.
  const all = async () => { for (let i = 0; i < 4; i++) await discover(deps()); };
  source.now = Date.UTC(2027, 0, 5);
  await all();
  assert.equal(await rating(), 2650);
  asked.length = 0;
  let list = listOf('2027-01', 2777);
  source.list = async month => (month === list.month ? list : null);
  await discover(deps());
  assert.deepEqual([await rating(), asked.length, await store.meta(LIST_MONTH)], [2777, 0, '2027-01']);
  list = listOf('2027-01', 2778);
  await discover(deps());
  assert.equal(await rating(), 2778);
  // Nobody is asked on the first days of a month without a list, and the look is not made sooner for it.
  source.now = Date.UTC(2027, 1, 1, 6);
  const report = (await discover(deps())).find(r => r.slug === 'ratings');
  assert.deepEqual([await rating(), asked.length, report?.lookAgain, report?.notes], [2778, 0, undefined, ['ratings: no FIDE list of 2027-02 yet']]);
  // From the 4th Lichess stands in, and the list wins again when it comes.
  source.now = Date.UTC(2027, 1, 4, 6);
  await all();
  assert.ok(asked.length > 0);
  assert.equal(await rating(), 2650);
  list = listOf('2027-02', 2780);
  await discover(deps());
  assert.equal(await rating(), 2780);
});

test('a player who is not on the list is asked for at Lichess; a broken list changes nothing', async () => {
  const { source, store, deps } = setUp('tata-steel-masters-2026');
  const [absent, ...others] = ANNOUNCED.find(a => a.config.slug === 'prague-masters-2027')!.field.map(f => f.fideId);
  const asked: number[] = [];
  source.now = Date.UTC(2027, 0, 2);
  source.list = async () => listOf('2027-01', 2777, [...others, ...ANNOUNCED.flatMap(a => a.field.map(f => f.fideId)).filter(id => id !== absent)]);
  source.rating = async (id?: number) => { asked.push(id ?? 0); return { title: 'GM', classical: 2700, rapid: 2700, blitz: 2700 }; };
  await discover(deps());
  assert.deepEqual(asked, [absent]);
  source.list = async () => { throw new Error('the FIDE list of 2027-01 is damaged'); };
  const before = JSON.stringify((await store.get('prague-masters-2027'))?.players);
  const report = (await discover(deps())).find(r => r.slug === 'ratings');
  assert.match(report?.notes[0] ?? '', /damaged/);
  assert.equal(JSON.stringify((await store.get('prague-masters-2027'))?.players), before);
});

test('old ratings are reported before an event needs the new ones', async () => {
  const { source, store, deps } = setUp('tata-steel-masters-2026');
  source.now = Date.UTC(2027, 1, 1);
  await discover(deps());
  const records = await store.list();
  const level = (month: string | null, now: number) => ratingProblems(month, records, now).map(p => p.level).join();
  assert.equal(level('2027-01', Date.UTC(2027, 1, 2)), '');
  assert.equal(level('2027-01', Date.UTC(2027, 1, 5)), 'todo');
  assert.equal(level('2027-01', Date.UTC(2027, 1, 12)), 'error');
  assert.equal(level('2027-02', Date.UTC(2027, 1, 12)), '');
  assert.equal(level('2027-02', Date.UTC(2027, 2, 12)), '');
});

test('a broadcast without the whole field does not take over the announced one', async () => {
  const { source, store, deps } = setUp('tata-steel-masters-2026');
  const { fixture } = source;
  source.now = Date.UTC(2027, 1, 1);
  await discover(deps());
  const [start, end] = [Date.UTC(2027, 1, 17, 14, 15), Date.UTC(2027, 1, 26, 15)];
  fixture.tour = { id: 'prague27', name: 'Prague International Chess Festival 2027 | Masters', tier: 5, info: { format: '10-player round-robin', fideTC: 'standard', location: 'Prague, Czechia' }, dates: [start, end] };
  const ten = fixture.players.slice(0, 10);
  fixture.rounds = [];
  fixture.games = [];
  const pass = async (n: number) => { fixture.players = ten.slice(0, n); await discover(deps()); const e = await store.get('prague-masters-2027') as EventRecord; return [e.state, e.config.tourId, e.players.length, placesOpen(e), (await store.forecasts(e.config.slug)).length]; };
  assert.deepEqual(await pass(0), ['published', 'prague27', 6, 4, 0]);
  assert.deepEqual(await pass(1), ['published', 'prague27', 6, 4, 0]);
  assert.deepEqual(await pass(10), ['published', 'prague27', 10, 0, 1]);
});
