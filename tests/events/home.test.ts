/** What the home page shows from one event to the next. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { groupOf } from '@/lib/events/progress';
import { N_RESULTS, pickHome, type HomeEvent } from '@/lib/home/pick';

const event = (id: string, startsAt: string, endsAt: string, more: Partial<HomeEvent> = {}): HomeEvent =>
  ({ id, section: 'open', startsAt, endsAt, live: false, over: false, won: false, top: true, charted: false, ...more });
const won = (id: string, endsAt: string, more: Partial<HomeEvent> = {}) => event(id, endsAt, endsAt, { over: true, won: true, ...more });
const at = (events: HomeEvent[], when: string) => pickHome(events, Date.parse(when));

const PAST = [
  won('blitz', '2026-12-30T18:00:00Z'), won('rapid', '2026-12-28', { top: false }), won('wcc', '2026-12-10', { top: false }),
  won('olympiad-women', '2026-09-27', { top: false, section: 'women' }), won('olympiad', '2026-09-27', { top: false }), won('candidates', '2026-04-15', { top: false, charted: true }),
];
const TATA = ['tata', '2027-01-16T13:00:00Z', '2027-01-31T17:00:00Z'] as const;
const PRAGUE = ['prague', '2027-02-16T14:00:00Z', '2027-02-25T17:00:00Z'] as const;
const tata = event(...TATA);
const tataWon = event(...TATA, { over: true, won: true, charted: true });
const prague = event(...PRAGUE);

test('from the World Blitz to the Prague Masters', () => {
  assert.deepEqual(at([tata, prague, ...PAST], '2026-12-31T08:00:00Z'), { top: 'blitz', results: ['rapid', 'wcc', 'olympiad', 'olympiad-women', 'candidates'], story: 'candidates' });
  assert.deepEqual(at([tata, prague, ...PAST], '2027-01-03T00:00:00Z'), { top: 'tata', results: ['blitz', 'rapid', 'wcc', 'olympiad', 'olympiad-women'], story: 'candidates' });
  // A rest day.
  assert.equal(at([tata, prague, ...PAST], '2027-01-20T09:00:00Z').top, 'tata');
  assert.deepEqual(at([tataWon, prague, ...PAST], '2027-02-01T09:00:00Z'), { top: 'tata', results: ['blitz', 'rapid', 'wcc', 'olympiad', 'olympiad-women'], story: 'tata' });
  assert.deepEqual(at([tataWon, prague, ...PAST], '2027-02-04T09:00:00Z'), { top: 'prague', results: ['tata', 'blitz', 'rapid', 'wcc', 'olympiad'], story: 'tata' });
});

test('without a next event the last winner stays, and an old one never comes back', () => {
  assert.equal(at([tataWon, ...PAST], '2027-02-14T09:00:00Z').top, 'tata');
  // A page whose field is not known yet has no favorite to show.
  assert.equal(at([tataWon, { ...prague, top: false }, ...PAST], '2027-02-04T09:00:00Z').top, 'tata');
});

test('an event being played comes before a fresh winner, and a live round before a rest day', () => {
  const other = event('other', '2027-02-01T10:00:00Z', '2027-02-05T18:00:00Z');
  assert.equal(at([tataWon, other, ...PAST], '2027-02-01T12:00:00Z').top, 'other');
  assert.equal(at([tata, event('match', '2027-01-18T10:00:00Z', '2027-01-22T18:00:00Z', { live: true })], '2027-01-20T12:00:00Z').top, 'match');
  const women = event('grand-swiss-women', '2027-05-10T10:00:00Z', '2027-05-25T18:00:00Z', { section: 'women', live: true });
  assert.equal(at([women, { ...women, id: 'grand-swiss', section: 'open' }], '2027-05-12T12:00:00Z').top, 'grand-swiss');
});

test('a tie waits for its playoff, and an event that never ended does not stay', () => {
  const tied = event(...TATA, { over: true });
  const pick = at([tied, ...PAST], '2027-02-01T09:00:00Z');
  assert.equal(pick.top, 'tata');
  assert.ok(!pick.results.includes('tata'));
  assert.equal(at([tata, prague, ...PAST], '2027-02-03T09:00:00Z').top, 'prague');
  assert.equal(at([], '2027-02-03T09:00:00Z').top, null);
  assert.ok(at([tied, ...PAST, ...PAST], '2027-02-01T09:00:00Z').results.length <= N_RESULTS);
});

test('the list of simulations moves an event from upcoming to now to past', () => {
  assert.equal(groupOf({ winner: false, live: false, done: 0 }), 'upcoming');
  assert.equal(groupOf({ winner: false, live: true, done: 0 }), 'now', 'round 1');
  assert.equal(groupOf({ winner: false, live: false, done: 3 }), 'now', 'a rest day');
  assert.equal(groupOf({ winner: false, live: false, done: 13 }), 'now', 'a playoff to come');
  assert.equal(groupOf({ winner: true, live: false, done: 13 }), 'past');
});
