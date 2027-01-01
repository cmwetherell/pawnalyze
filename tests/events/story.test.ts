/** npm test. Which rounds of past events get a post, and what it says. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { memoryStore } from '@/lib/events/store';
import { POST_LIMIT, postLength, sessionsOf, storyAt } from '@/lib/events/story';
import { discover, syncEvents, type SyncDeps } from '@/lib/events/sync';
import type { EventRecord } from '@/lib/events/types';
import type { WrbRound } from '@/lib/wrb/types';
import { LASTS, Replay } from './replay';

const HOUR = 3_600_000;

async function played(name: string, rounds: number) {
  const source = new Replay(name);
  const store = memoryStore();
  const deps = (): SyncDeps => ({ source, store, photos: async () => ({}), now: source.now, pause: async () => {}, stopAt: Infinity });
  source.now = source.start(1) - 24 * HOUR;
  await discover(deps());
  const only = async () => (await store.list()).find(e => e.config.tourId === source.fixture.tour.id) as EventRecord;
  const { slug } = (await only()).config;
  for (let r = 1; r <= rounds; r++) {
    source.now = source.start(r) + LASTS + HOUR / 10;
    await syncEvents([slug], deps());
  }
  return { record: await only(), forecasts: await store.forecasts(slug) };
}

test('a day of rapid is one session, a day of classical chess one round', () => {
  const rounds = (starts: (string | null)[]) => ({ rounds: starts.map((startsAt, i) => ({ number: i + 1, startsAt }) as WrbRound) });
  assert.deepEqual(sessionsOf(rounds(['2027-01-07T08:30:00Z', null, '2027-01-07T10:30:00Z', '2027-01-08T08:30:00Z', '2027-01-08T09:30:00Z'])), [3, 5]);
  assert.deepEqual(sessionsOf(rounds(['2027-01-16T13:00:00Z', '2027-01-17T13:00:00Z', '2027-01-19T13:00:00Z'])), [1, 2, 3]);
});

test('the posts of a tournament', async () => {
  const { record, forecasts } = await played('tata-steel-masters-2026', 13);
  const stories = Array.from({ length: 14 }, (_, n) => storyAt(record, forecasts, n));
  const told = stories.filter(s => s && s.kinds.length > 0);
  assert.ok(told.length >= 4 && told.length <= 8, `${told.length} posts`);
  for (const s of stories) assert.ok(s && postLength(s.text) <= POST_LIMIT && s.text.endsWith(s.url));
  assert.deepEqual(stories[0]?.kinds, ['preview']);
  assert.ok(stories[12]?.kinds.includes('last-round'));
  assert.deepEqual(stories[13]?.kinds, ['winner']);
  assert.match(stories[13]?.text ?? '', /^Nodirbek Abdusattorov wins .* with 9 points from 13 rounds\./);
  // As it stood then: nothing of the later rounds.
  assert.equal(Math.max(...(stories[6]?.chances ?? []).map(c => c.points)) <= 6, true);
  assert.ok(stories[6]?.results.every(r => r.startsWith('round 6: ')));
});

test('a story needs its round to be over', async () => {
  const { record, forecasts } = await played('tata-steel-masters-2026', 2);
  assert.ok(storyAt(record, forecasts, 2));
  assert.equal(storyAt(record, forecasts, 3), null);
});

test('a match that ends early', async () => {
  const { record, forecasts } = await played('world-championship-2026', 13);
  const end = storyAt(record, forecasts, 13);
  assert.deepEqual(end?.kinds, ['winner']);
  assert.match(end?.text ?? '', /^Javokhir Sindarov wins the World Chess Championship 2026, 7½–5½\./);
});
