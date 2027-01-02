import { cacheLife, cacheTag } from 'next/cache';

import { fromDb } from '@/lib/fromDb';
import type { WrbData } from '@/lib/wrb/queries';
import type { OddsPoint } from '@/lib/wrb/types';
import { problemsOf, ratingProblems, type Problem } from './checks';
import { isSlug } from './eligibility';
import { counted } from './lineup';
import { favorites, progressOf } from './progress';
import { windowsOf, type Window } from './schedule';
import { announcedKey } from './series';
import { LIST_MONTH } from './ratings';
import { siblingsOf, type Sibling } from './siblings';
import { neonStore } from './store';
import type { EventClock, EventConfig, EventForecast, EventRecord, EventState } from './types';

export const EVENTS_TAG = 'elite-events';
export const SCHEDULE_TAG = 'elite-schedule';
export const eventTag = (slug: string) => `elite-event-${slug}`;
/** When `discover` last ran to its end. */
export const DISCOVERED = 'discovered-at';
/** When it is due again: half a day later, or when a field that was still unknown should be there. */
export const NEXT_LOOK = 'next-look-at';
/** The announced events as the last look saw them. */
export const ANNOUNCED_SEEN = 'announced-seen';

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

/**
 * The same tournament for the other section or at the other speed. With the event's own tag and not through `getEvents`,
 * whose tag would send every finished page back whenever a live event changes. Siblings are found by the same look.
 */
export async function getSiblings(slug: string): Promise<Sibling[]> {
  'use cache: remote';
  cacheLife('max');
  cacheTag(eventTag(slug));
  return orEmpty(`siblings of ${slug}`, async () => {
    const all = (await neonStore.list()).filter(r => r.state === 'published').map(r => r.config);
    const event = all.find(c => c.slug === slug);
    return event ? siblingsOf(event, all) : [];
  }, []);
}

export interface EventSummary {
  slug: string; name: string; section: EventConfig['section']; kind: EventConfig['kind']; cycles: number; clock: EventClock; location: string; startsAt: string; endsAt: string;
  rounds: number; done: number; players: number; live: boolean; over: boolean;
  /** Once it is over: the evening of the last round played, which for a match can come before `endsAt`. */
  endedAt: string | null;
  /** There is a forecast after every round, so its odds can be drawn from start to end. */
  charted: boolean;
  /** The winner, else the favorite. */
  first: { fideId: number; name: string; fed: string; chance: number | null } | null;
  winner: boolean;
  /** Chance of the winner before round 1. */
  before: number | null;
}

const LAST_ROUND = 8 * 3_600_000;
function endOf({ config, rounds }: EventRecord): string {
  const played = rounds.filter(r => r.status === 'finished' && r.startsAt).map(r => Date.parse(r.startsAt as string));
  const planned = Date.parse(config.endsAt);
  return new Date(played.length > 0 ? Math.min(planned, Math.max(...played) + LAST_ROUND) : planned).toISOString();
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
      const [top] = favorites(forecasts.at(-1));
      const first = players.find(p => p.fideId === (winner ?? top?.fideId));
      return {
        slug: c.slug, name: c.name, section: c.section, kind: c.kind, cycles: c.cycles, clock: c.clock, location: c.location, startsAt: c.startsAt, endsAt: c.endsAt, rounds: c.rounds, done, players: players.length,
        live: live || rounds.some(r => r.status === 'live'), over,
        endedAt: over ? endOf(record) : null,
        charted: Array.from({ length: done + 1 }, (_, seq) => seq).every(seq => forecasts.some(f => f.seq === seq)),
        first: first ? { fideId: first.fideId, name: first.name, fed: first.fed, chance: winner === null ? top?.pTitle ?? null : null } : null, winner: winner !== null,
        before: forecasts.find(f => f.seq === 0)?.odds.find(o => o.fideId === winner)?.pTitle ?? null,
      };
    }));
    return out.sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt));
  }, []);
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
    const [records, at, seen] = await Promise.all([neonStore.list(), neonStore.meta(NEXT_LOOK), neonStore.meta(ANNOUNCED_SEEN)]);
    return { windows: records.filter(r => r.state === 'published' && r.config.tourId && !progressOf(r).over).flatMap(r => windowsOf(r.config.slug, r.config.clock, r.rounds)), lookAt: seen === announcedKey() ? Number(at) || 0 : 0 };
  }, { windows: [], lookAt: 0 });
}

export interface HealthRow { slug: string; name: string; state: EventState; startsAt: string; endsAt: string; round: string; syncedAt: string | null; tour: string | null; problems: Problem[] }

export async function getHealth(now: number): Promise<{ discoveredAt: string | null; ratings: { month: string | null; problems: Problem[] }; events: HealthRow[] }> {
  return orEmpty('event health', async () => {
    const [records, at, month] = await Promise.all([neonStore.list(), neonStore.meta(DISCOVERED), neonStore.meta(LIST_MONTH)]);
    const events = await Promise.all(records.map(async (r): Promise<HealthRow> => ({
      slug: r.config.slug, name: r.config.name, state: r.state, startsAt: r.config.startsAt, endsAt: r.config.endsAt, round: `${progressOf(r).done} of ${r.config.rounds}`,
      syncedAt: r.syncedAt, tour: r.config.tourId, problems: problemsOf(r, r.state === 'published' ? await neonStore.forecasts(r.config.slug) : [], now),
    })));
    return { discoveredAt: at ? new Date(Number(at)).toISOString() : null, ratings: { month, problems: ratingProblems(month, records, now) }, events: events.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)) };
  }, { discoveredAt: null, ratings: { month: null, problems: [] }, events: [] });
}

/** The event as the components of lib/wrb read one. */
export function asWrbData({ record, forecasts }: EventData): WrbData {
  const odds = forecasts.flatMap(f => f.odds.map((o): OddsPoint => ({ seq: f.seq, fideId: o.fideId, pTop4: o.pTop, pFinal: 0, pTitle: o.pTitle })));
  return { players: record.players, rounds: record.rounds, games: counted(record).shown, odds };
}
