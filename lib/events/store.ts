/** The elite_* tables on Neon. An event is one row, written whole, so a page never sees half a round; forecasts are their own rows. */
import { createKysely } from '@vercel/postgres-kysely';
import { sql } from 'kysely';

import type { EventConfig, EventForecast, EventOdds, EventPhoto, EventRecord, EventState } from './types';

interface EventsTable {
  slug: string; state: string; reason: string | null; config: string; players: string; rounds: string; games: string; photos: string;
  synced_at: Date | null; error: string | null; updated_at: Date;
}
interface OddsTable { slug: string; seq: number; basis: string; sims: number; odds: string; created_at: Date }
interface PhotosTable { fide_id: number; photo: string; updated_at: Date }
interface MetaTable { key: string; value: string; updated_at: Date }
interface EventsDatabase { elite_events: EventsTable; elite_odds: OddsTable; elite_meta: MetaTable; elite_photos: PhotosTable }

/** Everything the sync needs of a database; the replay test brings its own. */
export interface EventStore {
  list(): Promise<EventRecord[]>;
  get(slug: string): Promise<EventRecord | null>;
  put(record: EventRecord): Promise<void>;
  forecasts(slug: string): Promise<EventForecast[]>;
  putForecast(slug: string, forecast: EventForecast): Promise<void>;
  dropForecast(slug: string, seq: number): Promise<void>;
  /** The shared set of player photos, by FIDE ID: those of these players that are in it. */
  photos(ids: number[]): Promise<Record<string, EventPhoto>>;
  putPhotos(photos: Record<string, EventPhoto>): Promise<void>;
  meta(key: string): Promise<string | null>;
  putMeta(key: string, value: string): Promise<void>;
}

const db = () => createKysely<EventsDatabase>();
/** jsonb comes back parsed. */
const as = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;

/** Adds the tables where they do not exist yet; never changes or drops one. */
export async function ensureTables(): Promise<void> {
  const d = db();
  await sql`CREATE TABLE IF NOT EXISTS elite_events (
    slug text PRIMARY KEY, state text NOT NULL, reason text, config jsonb NOT NULL, players jsonb NOT NULL, rounds jsonb NOT NULL, games jsonb NOT NULL,
    photos jsonb NOT NULL, synced_at timestamptz, error text, updated_at timestamptz NOT NULL DEFAULT now())`.execute(d);
  await sql`CREATE TABLE IF NOT EXISTS elite_odds (
    slug text NOT NULL, seq integer NOT NULL, basis text NOT NULL, sims integer NOT NULL, odds jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (slug, seq))`.execute(d);
  await sql`CREATE TABLE IF NOT EXISTS elite_photos (fide_id integer PRIMARY KEY, photo jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())`.execute(d);
  await sql`CREATE TABLE IF NOT EXISTS elite_meta (key text PRIMARY KEY, value text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())`.execute(d);
}

const toRecord = (r: EventsTable): EventRecord => ({
  config: as<EventConfig>(r.config), state: r.state as EventState, reason: r.reason, players: as(r.players), rounds: as(r.rounds), games: as(r.games), photos: as(r.photos),
  syncedAt: r.synced_at ? new Date(r.synced_at).toISOString() : null, error: r.error,
});

export const neonStore: EventStore = {
  list: async () => (await db().selectFrom('elite_events').selectAll().execute()).map(toRecord),
  get: async slug => {
    const row = await db().selectFrom('elite_events').selectAll().where('slug', '=', slug).executeTakeFirst();
    return row ? toRecord(row) : null;
  },
  put: async e => {
    const row = {
      state: e.state, reason: e.reason, config: JSON.stringify(e.config), players: JSON.stringify(e.players), rounds: JSON.stringify(e.rounds), games: JSON.stringify(e.games),
      photos: JSON.stringify(e.photos), synced_at: e.syncedAt ? new Date(e.syncedAt) : null, error: e.error, updated_at: new Date(),
    };
    await db().insertInto('elite_events').values({ slug: e.config.slug, ...row }).onConflict(oc => oc.column('slug').doUpdateSet(row)).execute();
  },
  forecasts: async slug => (await db().selectFrom('elite_odds').selectAll().where('slug', '=', slug).orderBy('seq').execute())
    .map(r => ({ seq: r.seq, basis: r.basis, sims: r.sims, odds: as<EventOdds[]>(r.odds) })),
  putForecast: async (slug, f) => {
    const row = { basis: f.basis, sims: f.sims, odds: JSON.stringify(f.odds), created_at: new Date() };
    await db().insertInto('elite_odds').values({ slug, seq: f.seq, ...row }).onConflict(oc => oc.columns(['slug', 'seq']).doUpdateSet(row)).execute();
  },
  dropForecast: async (slug, seq) => { await db().deleteFrom('elite_odds').where('slug', '=', slug).where('seq', '=', seq).execute(); },
  photos: async ids => (ids.length === 0 ? {} : Object.fromEntries((await db().selectFrom('elite_photos').selectAll().where('fide_id', 'in', ids).execute()).map(r => [r.fide_id, as<EventPhoto>(r.photo)]))),
  putPhotos: async photos => {
    for (const [id, p] of Object.entries(photos)) {
      const row = { photo: JSON.stringify(p), updated_at: new Date() };
      await db().insertInto('elite_photos').values({ fide_id: Number(id), ...row }).onConflict(oc => oc.column('fide_id').doUpdateSet(row)).execute();
    }
  },
  meta: async key => (await db().selectFrom('elite_meta').select('value').where('key', '=', key).executeTakeFirst())?.value ?? null,
  putMeta: async (key, value) => {
    const row = { value, updated_at: new Date() };
    await db().insertInto('elite_meta').values({ key, ...row }).onConflict(oc => oc.column('key').doUpdateSet(row)).execute();
  },
};

export function memoryStore(): EventStore {
  const events = new Map<string, string>();
  const odds = new Map<string, Map<number, EventForecast>>();
  const meta = new Map<string, string>();
  const faces = new Map<string, EventPhoto>();
  const of = (slug: string) => odds.get(slug) ?? odds.set(slug, new Map()).get(slug) as Map<number, EventForecast>;
  return {
    list: async () => [...events.values()].map(v => JSON.parse(v) as EventRecord),
    get: async slug => { const v = events.get(slug); return v ? JSON.parse(v) as EventRecord : null; },
    put: async e => { events.set(e.config.slug, JSON.stringify(e)); },
    forecasts: async slug => [...of(slug).values()].sort((a, b) => a.seq - b.seq),
    putForecast: async (slug, f) => { of(slug).set(f.seq, f); },
    dropForecast: async (slug, seq) => { of(slug).delete(seq); },
    photos: async ids => Object.fromEntries(ids.flatMap(id => { const p = faces.get(String(id)); return p ? [[id, p]] : []; })),
    putPhotos: async photos => { for (const [id, p] of Object.entries(photos)) faces.set(id, p); },
    meta: async key => meta.get(key) ?? null,
    putMeta: async (key, value) => { meta.set(key, value); },
  };
}
