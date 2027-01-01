import assert from 'node:assert/strict';
import { test } from 'node:test';

import { eventName } from '@/lib/events/eligibility';
import { ANNOUNCED } from '@/lib/events/series';
import { siblingsOf } from '@/lib/events/siblings';
import type { EventConfig } from '@/lib/events/types';

const announced = ANNOUNCED.map(a => a.config);
const event = (slug: string, name: string, section: EventConfig['section'], startsAt: string, clock: EventConfig['clock'] = 'classical') => ({ slug, name, section, clock, startsAt });
const labels = (slug: string, all: Parameters<typeof siblingsOf>[1]) => siblingsOf(all.find(e => e.slug === slug)!, all).map(s => s.label);

test('the four events of Tata Steel India know each other', () => {
  const four = ['tata-steel-india-rapid-2027', 'tata-steel-india-blitz-2027', 'tata-steel-india-womens-rapid-2027', 'tata-steel-india-womens-blitz-2027'];
  for (const slug of four) {
    const found = siblingsOf(announced.find(e => e.slug === slug)!, announced);
    assert.deepEqual(found.map(s => s.slug), four);
    assert.deepEqual(found.map(s => s.label), ['Rapid', 'Blitz', 'Women’s rapid', 'Women’s blitz']);
  }
  assert.deepEqual(labels('tata-steel-masters-2027', announced), []);
  assert.deepEqual(labels('prague-masters-2027', announced), []);
});

test('an open and a women’s event of the same days, by the names Lichess gives', () => {
  const swiss = [event('a', eventName('FIDE Grand Swiss 2027 | Open'), 'open', '2027-05-10'), event('b', eventName('FIDE Grand Swiss 2027 | Women'), 'women', '2027-05-10'), event('c', 'FIDE Women’s Grand Swiss 2027', 'women', '2027-09-10')];
  assert.deepEqual(labels('a', swiss), ['Open', 'Women']);
  assert.deepEqual(labels('c', swiss), []);
});

test('two that cannot be told apart are not offered', () => {
  const twins = [event('a', 'Duel 2027', 'open', '2027-05-10'), event('b', 'Duel Open 2027', 'open', '2027-05-11')];
  assert.deepEqual(labels('a', twins), []);
});
