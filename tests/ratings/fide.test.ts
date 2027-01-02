import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { doubtsOf, faultsOf, isStrong, monthOf, readPublished, rowReader, stampOf, type PublishedList } from '@/lib/ratings/fide';

// Copied from standard_jan27frl.txt.
const HEADING = 'ID Number      Name                                                         Fed Sex Tit  WTit OTit           FOA JAN27 Gms K  B-day Flag';
const line = (id: number, name: string, fed: string, sex: string, tit: string, wtit: string, rating: number | string) =>
  `${String(id).padEnd(15)}${name.padEnd(61)}${fed} ${sex.padEnd(4)}${tit.padEnd(5)}${wtit.padEnd(5)}${''.padEnd(19)}${String(rating).padEnd(6)}${'0'.padEnd(4)}10 1998  w   `;

test('a row of the list', () => {
  const read = rowReader(HEADING, '2027-01');
  assert.deepEqual(read(line(4147103, 'Goryachkina, Aleksandra', 'FID', 'F', 'GM', 'WGM', 2540)), { id: 4147103, name: 'Goryachkina, Aleksandra', woman: true, title: 'GM', rating: 2540 });
  assert.equal(read(line(25073230, 'Rakshitta Ravi', 'IND', 'F', '', 'WGM', 2384)).title, 'WGM');
  assert.equal(read(line(1, 'Nobody', 'NED', 'M', '', '', 1500)).title, null);
  assert.deepEqual([isStrong(read(line(1, 'A', 'NED', 'F', '', '', 2200))), isStrong(read(line(1, 'A', 'NED', 'M', '', '', 2200)))], [true, false]);
});

test('a list that is not what it should be is refused', () => {
  assert.equal(stampOf('2026-12'), 'DEC26');
  assert.equal(monthOf(Date.UTC(2027, 0, 31, 23, 59)), '2027-01');
  // Last month's file under this month's name.
  assert.throws(() => rowReader(HEADING, '2027-02'), /FEB27/);
  assert.throws(() => rowReader('<!DOCTYPE html>', '2027-01'), /ID Number/);
  const read = rowReader(HEADING, '2027-01');
  for (const bad of [line(1, 'A', 'NED', 'M', '', '', ''), line(1, 'A', 'NED', 'M', '', '', 9999), 'cut off', line(1, 'A', 'NED', 'M', '', '', 2500).slice(3)]) assert.throws(() => read(bad), /not a row/);
  // A column more in front of the rating is followed.
  const wider = rowReader(HEADING.replace('FOA JAN27', 'FOA XYZ JAN27'), '2027-01');
  const row = line(7, 'A', 'NED', 'M', 'GM', '', 2500);
  assert.equal(wider(`${row.slice(0, 113)}abc ${row.slice(113)}`).rating, 2500);
});

const list = (month: string, rating: (i: number) => number | null, n = 2000): PublishedList => ({
  v: 1, month, modified: '', rows: { classical: 580_000, rapid: 500_000, blitz: 330_000 }, players: Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, ['GM', rating(i), rating(i), rating(i)]])),
});
const december = list('2026-12', () => 2500);

test('a month is compared with the one before', () => {
  const normal = list('2027-01', i => 2500 + (i % 3 === 0 ? 8 : 0));
  assert.deepEqual(faultsOf(normal, december), []);
  assert.match(faultsOf({ ...normal, rows: { ...normal.rows, rapid: 20_000 } }, december).join(), /only 20000 players in the rapid/);
  assert.match(faultsOf({ ...normal, rows: { ...normal.rows, blitz: 300_000 } }, december).join(), /the month before/);
  assert.match(faultsOf(list('2027-01', i => (i < 100 ? null : 2510)), december).join(), /100 of 2000 strong players are missing/);
  assert.match(faultsOf(list('2027-01', i => (i < 50 ? 2100 : 2510)), december).join(), /50 of 2000 strong players moved/);
  assert.match(faultsOf(list('2027-01', () => 2500), december).join(), /nearly the same/);
  // The same month read again may well be the same.
  assert.deepEqual(faultsOf(normal, normal), []);
});

test('a wrong FIDE ID is noticed', () => {
  const l = list('2027-01', () => 2600, 3);
  const names = new Map([[1, 'Erigaisi Arjun'], [2, 'Navara, David'], [3, 'Nepomniachtchi, Ian']]);
  assert.deepEqual(doubtsOf(l, names, [{ fideId: 1, name: 'Arjun Erigaisi' }, { fideId: 3, name: 'Nepomniachtchi, Ian' }]), []);
  assert.deepEqual(doubtsOf(l, names, [{ fideId: 2, name: 'Finek, Vaclav' }, { fideId: 9, name: 'So, Wesley' }]), ['2 is Navara, David at FIDE, announced as Finek, Vaclav', 'So, Wesley (9) is on none of the lists']);
});

test('the site takes only the right month in the right shape', () => {
  const good = list('2027-01', () => 2600);
  assert.equal(readPublished(good, '2027-01'), good);
  assert.throws(() => readPublished(good, '2027-02'), /not the FIDE list/);
  for (const bad of [null, 'x', {}, { ...good, v: 2 }]) assert.throws(() => readPublished(bad, '2027-01'), /not the FIDE list/);
  assert.throws(() => readPublished(list('2027-01', () => 2600, 10), '2027-01'), /damaged/);
  assert.throws(() => readPublished({ ...good, players: { ...good.players, 1: ['GM', '2600', null, null] } }, '2027-01'), /damaged/);
});

test('the list in the repository can be used', () => {
  const held = JSON.parse(readFileSync(new URL('../../lib/ratings/list.json', import.meta.url), 'utf8')) as PublishedList;
  assert.equal(readPublished(held, held.month), held);
});
