import assert from 'node:assert/strict';
import { test } from 'node:test';

import { eventsSitemap, lastPlayed } from '@/lib/events/sitemap';
import type { EventRecord } from '@/lib/events/types';
import { pageMeta } from '@/lib/meta';
import type { WrbRound } from '@/lib/wrb/types';

const round = (number: number, startsAt: string | null, status: WrbRound['status']): WrbRound => ({ roundId: String(number), stage: 'swiss', number, name: '', startsAt, status });
const event = (rounds: WrbRound[]) => ({ config: { slug: 'tata-2027' }, players: [{ fideId: 7 }, { fideId: 9 }], rounds }) as unknown as EventRecord;

test('the sitemap lists an event and its players', () => {
  const xml = eventsSitemap([event([round(1, '2027-01-07T09:00:00Z', 'scheduled')])]);
  assert.deepEqual([...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]), ['', '/players/7', '/players/9'].map(p => `https://www.pawnalyze.com/simulations/tata-2027${p}`));
  assert.ok(!xml.includes('lastmod'));
});

test('its day is that of the last round begun', () => {
  const rounds = [round(1, '2027-01-07T09:00:00Z', 'finished'), round(2, '2027-01-08T09:00:00.000Z', 'live'), round(3, '2027-01-09T09:00:00Z', 'scheduled'), round(4, null, 'scheduled')];
  assert.equal(lastPlayed(event(rounds)), '2027-01-08');
  assert.equal(eventsSitemap([event(rounds)]).split('<lastmod>2027-01-08</lastmod>').length, 4);
});

test('every page names its own address', () => {
  assert.deepEqual(pageMeta('Tata', 'Odds', { path: '/simulations/tata-2027' }).alternates, { canonical: '/simulations/tata-2027' });
});
