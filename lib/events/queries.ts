import { cacheLife, cacheTag } from 'next/cache';

import { fromDb } from '@/lib/fromDb';
import type { WrbData } from '@/lib/wrb/queries';
import type { OddsPoint } from '@/lib/wrb/types';
import { problemsOf, type Problem } from './checks';
import { isSlug } from './eligibility';
import { progressOf } from './progress';
import { windowsOf, type Window } from './schedule';
import { neonStore } from './store';
import type { EventClock, EventConfig, EventForecast, EventRecord, EventState } from './types';

export const EVENTS_TAG = 'elite-events';
export const SCHEDULE_TAG = 'elite-schedule';
export const eventTag = (slug: string) => `elite-event-${slug}`;
/** When `discover` last ran to its end. */
export const DISCOVERED = 'discovered-at';
/** When it is due again: half a day later, or when a field that was still unknown should be there. */
export const NEXT_LOOK = 'next-look-at';

export const eventHref = (slug: string) => `/simulations/${slug}`;

const isMissingRelation = (err: unknown) => (err as { code?: string } | null)?.code === '42P01';
/** Before the first pass there are no tables, and so no events. */
async function orEmpty<T>(what: string, read: () => Promise<T>, empty: T): Promise<T> {
  try {
    return await fromDb(what, read);
  } catch (err) {
    if (isMissingRelation(err)) return empty;
    console.error('[events] read failed:', err instanceof Error ? err.stack : JSON.stringify(err));
    throw err;
  }
}

export interface EventData { record: EventRecord; forecasts: EventForecast[] }

/** One event with all its forecasts; null when it has no page. */
export async function getEvent(slug: string): Promise<EventData | null> {
  return isSlug(slug) ? readEvent(slug) : null;
}

/**
 * Shared by all servers. Only the event's own tag: a round of one event must not send every finished event back to the
 * database, so once an event is over nothing refreshes it but a correction.
 */
async function readEvent(slug: string): Promise<EventData | null> {
  'use cache: remote';
  cacheLife('max');
  cacheTag(eventTag(slug));
  return orEmpty(`event ${slug}`, async () => {
    const record = await neonStore.get(slug);
    return record?.state === 'published' ? { record, forecasts: await neonStore.forecasts(slug) } : null;
  }, null);
}

export interface EventSummary {
  slug: string; name: string; section: EventConfig['section']; kind: EventConfig['kind']; cycles: number; clock: EventClock; location: string; startsAt: string; endsAt: string;
  rounds: number; done: number; players: number; live: boolean; over: boolean;
  /** The winner, else the favorite. */
  first: { fideId: number; name: string; fed: string; chance: number | null } | null;
  winner: boolean;
  /** Chance of the winner before round 1. */
  before: number | null;
}

/** Every published event, newest first: for the lists of the site. */
export async function getEvents(): Promise<EventSummary[]> {
  'use cache: remote';
  cacheLife('max');
  cacheTag(EVENTS_TAG);
  return orEmpty('list of events', async () => {
    const records = (await neonStore.list()).filter(r => r.state === 'published');
    const out = await Promise.all(records.map(async (record): Promise<EventSummary> => {
      const { config: c, players, rounds } = record;
      const forecasts = await neonStore.forecasts(c.slug);
      const { done, over, live, winner } = progressOf(record);
      const top = forecasts.at(-1)?.odds[0];
      const first = players.find(p => p.fideId === (winner ?? top?.fideId));
      return {
        slug: c.slug, name: c.name, section: c.section, kind: c.kind, cycles: c.cycles, clock: c.clock, location: c.location, startsAt: c.startsAt, endsAt: c.endsAt, rounds: c.rounds, done, players: players.length,
        live: live || rounds.some(r => r.status === 'live'), over,
        first: first ? { fideId: first.fideId, name: first.name, fed: first.fed, chance: winner === null ? top?.pTitle ?? null : null } : null, winner: winner !== null,
        before: forecasts.find(f => f.seq === 0)?.odds.find(o => o.fideId === winner)?.pTitle ?? null,
      };
    }));
    return out.sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt));
  }, []);
}

const DAY = 86_400_000;
/** On the home page from this long before the start until this long after the end. */
const BEFORE = 5 * DAY;
const AFTER = 2 * DAY;

/** The event of the hour: one being played, else the next, else the last; an open section before a women's one on the same days. */
export function pickFeatured(events: EventSummary[], now: number): EventSummary | null {
  const near = events.filter(e => Date.parse(e.startsAt) - BEFORE < now && now < Date.parse(e.endsAt) + AFTER);
  const rank = (e: EventSummary) => (e.live ? 0 : e.over ? 3 : Date.parse(e.startsAt) < now ? 1 : 2);
  const women = (e: EventSummary) => (e.section === 'women' ? 1 : 0);
  return near.sort((a, b) => rank(a) - rank(b) || Date.parse(a.startsAt) - Date.parse(b.startsAt) || women(a) - women(b))[0] ?? null;
}

/** Looked at again every hour, and whenever an event changes. */
export async function getFeatured(): Promise<EventData | null> {
  'use cache'; // drift-ok: reads the shared entries below, not the database
  cacheLife('hours');
  cacheTag(EVENTS_TAG);
  const event = pickFeatured(await getEvents(), Date.now());
  return event && getEvent(event.slug);
}

/**
 * What the cron needs to decide if there is anything to do. Shared between its runs and refreshed by every pass, so the
 * runs between events wake neither the database nor Lichess.
 */
export async function getSchedule(): Promise<{ windows: Window[]; lookAt: number }> {
  'use cache: remote';
  cacheLife('days');
  cacheTag(SCHEDULE_TAG);
  return orEmpty('event schedule', async () => {
    const [records, at] = await Promise.all([neonStore.list(), neonStore.meta(NEXT_LOOK)]);
    return { windows: records.filter(r => r.state === 'published' && r.config.tourId && !progressOf(r).over).flatMap(r => windowsOf(r.config.slug, r.config.clock, r.rounds)), lookAt: Number(at) || 0 };
  }, { windows: [], lookAt: 0 });
}

export interface HealthRow { slug: string; name: string; state: EventState; startsAt: string; endsAt: string; round: string; syncedAt: string | null; tour: string | null; problems: Problem[] }

export async function getHealth(now: number): Promise<{ discoveredAt: string | null; events: HealthRow[] }> {
  return orEmpty('event health', async () => {
    const [records, at] = await Promise.all([neonStore.list(), neonStore.meta(DISCOVERED)]);
    const events = await Promise.all(records.map(async (r): Promise<HealthRow> => ({
      slug: r.config.slug, name: r.config.name, state: r.state, startsAt: r.config.startsAt, endsAt: r.config.endsAt, round: `${progressOf(r).done} of ${r.config.rounds}`,
      syncedAt: r.syncedAt, tour: r.config.tourId, problems: problemsOf(r, r.state === 'published' ? await neonStore.forecasts(r.config.slug) : [], now),
    })));
    return { discoveredAt: at ? new Date(Number(at)).toISOString() : null, events: events.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)) };
  }, { discoveredAt: null, events: [] });
}

/** The event as the components of lib/wrb read one. */
export function asWrbData({ record, forecasts }: EventData): WrbData {
  const odds = forecasts.flatMap(f => f.odds.map((o): OddsPoint => ({ seq: f.seq, fideId: o.fideId, pTop4: o.pTop, pFinal: 0, pTitle: o.pTitle })));
  return { players: record.players, rounds: record.rounds, games: record.games, odds };
}
