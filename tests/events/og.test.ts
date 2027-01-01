/** The share images of events, drawn at every stage. OG_OUT=<folder> keeps them, to look at. */
import assert from 'node:assert/strict';
import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import type { ReactElement } from 'react';

import { datesOf, eventCard, facesFor } from '@/lib/events/ogImage';
import type { EventData } from '@/lib/events/queries';
import { ANNOUNCED } from '@/lib/events/series';
import { memoryStore } from '@/lib/events/store';
import { discover, syncEvents, type SyncDeps } from '@/lib/events/sync';
import type { EventPhoto } from '@/lib/events/types';
import { ogPhotos } from '@/lib/og/faces';
import { OG_SIZE, drawOg } from '@/lib/og/kit';
import { wrbCard, wrbFaces } from '@/lib/wrb/ogImage';
import { WRB_PHOTOS } from '@/lib/wrb/photos';
import type { WrbData } from '@/lib/wrb/queries';
import type { WrbEvent, WrbGame, WrbPlayer } from '@/lib/wrb/types';
import { LASTS, Replay } from './replay';

const HOUR = 3_600_000;

async function draw(name: string, card: ReactElement) {
  const png = Buffer.from(await (await drawOg(card)).arrayBuffer());
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [OG_SIZE.width, OG_SIZE.height]);
  // X and WhatsApp give up on large images.
  assert.ok(png.byteLength < 1_000_000, `${name}: ${png.byteLength} bytes`);
  if (process.env.OG_OUT) writeFileSync(path.join(process.env.OG_OUT, `${name}.png`), png);
}

const drawEvent = async (name: string, data: EventData) => draw(name, eventCard(data, await ogPhotos(facesFor(data), data.record.photos)));

/** The event as it stood once `round` was over. */
async function after(fixture: string, rounds: number[]): Promise<EventData[]> {
  const source = new Replay(fixture);
  const store = memoryStore();
  const deps = (): SyncDeps => ({ source, store, photos: async () => ({}), now: source.now, pause: async () => {}, stopAt: Infinity });
  const out: EventData[] = [];
  source.now = source.start(1) - 24 * HOUR;
  await discover(deps());
  const slug = async () => (await store.list()).find(e => e.config.tourId === source.fixture.tour.id)?.config.slug as string;
  for (const r of rounds) {
    if (r > 0) { source.now = source.start(r) + LASTS + HOUR; await syncEvents([await slug()], deps()); }
    const record = await store.get(await slug());
    assert.ok(record);
    out.push(structuredClone({ record, forecasts: await store.forecasts(await slug()) }));
  }
  return out;
}

test('every cut-out has a PNG for the share images', () => {
  for (const p of Object.values(WRB_PHOTOS)) assert.ok(existsSync(path.join('public', p.src.replace(/\.webp$/, '-og.png'))), p.src);
});

test('dates on a card', () => {
  assert.equal(datesOf('2027-01-16T13:00:00Z', '2027-01-31T17:00:00Z'), 'Jan 16 to 31, 2027');
  assert.equal(datesOf('2026-11-22T13:00:00Z', '2026-12-13T17:00:00Z'), 'Nov 22 to Dec 13, 2026');
});

test('a round-robin, before, during and after', async () => {
  const [before, during, over] = await after('tata-steel-masters-2026', [0, 5, 13]);
  assert.equal(facesFor(before).length, 4);
  await drawEvent('robin-before', before);
  await drawEvent('robin-during', during);
  assert.equal(facesFor(over).length, 4);
  await drawEvent('robin-over', over);
});

test('a match, before, during and after', async () => {
  const [before, during, over] = await after('niemann-nepomniachtchi-2026', [0, 3, 8]);
  await drawEvent('match-before', before);
  await drawEvent('match-during', during);
  await drawEvent('match-over', over);
});

test('an announced event: part of the field, no odds, one photo from elsewhere and one missing', async () => {
  const prague = ANNOUNCED.find(a => a.config.slug === 'prague-masters-2027');
  assert.ok(prague);
  const players = prague.field.map((p): WrbPlayer => ({ ...p, title: null, performance: null, official: null }));
  await drawEvent('announced', { record: { config: { ...prague.config, tourId: null, winner: null }, state: 'published', reason: null, players, rounds: [], games: [], photos: {}, syncedAt: null, error: null }, forecasts: [] });
});

test('a World Rapid and a World Blitz', async () => {
  const person = (fideId: number, name: string, fed: string, rank: number, points: number): WrbPlayer => ({ fideId, name, title: 'GM', fed, rating: 2700, performance: null, official: { rank, points, afterRound: 13, buchholz: 0, buchholzCut1: 0 } });
  const players = [person(25060783, 'Pranav, V', 'IND', 1, 10), person(1503014, 'Carlsen, Magnus', 'NOR', 2, 9.5), person(24133795, 'Sarana, Alexey', 'SRB', 3, 9.5), person(44507356, 'Gurel, Ediz', 'TUR', 4, 9)];
  const game = (number: number, stage: WrbGame['stage'], whiteId: number, blackId: number, result: WrbGame['result']): WrbGame => ({ gameId: `${stage}${number}`, roundId: `${stage}${number}`, stage, number, board: 1, whiteId, blackId, whiteName: '', blackName: '', result });
  const swiss = Array.from({ length: 13 }, (_, i) => game(i + 1, 'swiss', 25060783, 1503014, '1/2-1/2'));
  const odds = players.map((p, i) => ({ seq: 0, fideId: p.fideId, pTop4: 0, pFinal: 0, pTitle: [0.004, 0.21, 0.02, 0.002][i] }));
  const rounds = swiss.map(g => ({ roundId: g.roundId, stage: 'swiss' as const, number: g.number, name: '', startsAt: null, status: 'finished' as const }));
  const show = async (event: WrbEvent, data: WrbData) => draw(event, wrbCard(event, data, await ogPhotos(wrbFaces(event, data))));
  await show('rapid-open', { players, games: swiss, rounds, odds });
  const final = [game(1, 'final', 1503014, 44507356, '1-0'), game(2, 'final', 44507356, 1503014, '0-1'), game(3, 'final', 1503014, 44507356, '1/2-1/2')];
  await show('blitz-open', { players, games: [...swiss, ...final], rounds, odds });
});

test('a photo that cannot be read leaves the card standing', async () => {
  const gone = { src: 'http://127.0.0.1:9/none.jpg', alt: '', author: 'A', license: 'CC BY 4.0', licenseUrl: '', sourceUrl: '', title: '', modified: '', width: 1, height: 1 } satisfies EventPhoto;
  let missed = 0;
  const photos = await ogPhotos([1], { 1: gone }, () => { missed++; });
  assert.deepEqual([photos.size, missed], [0, 1]);
});
