import { cacheLife, cacheTag } from 'next/cache';

import { EVENTS_TAG, getEvents, type EventSummary } from '@/lib/events/queries';
import { OLYMPIAD_EVENTS } from '@/lib/olympiad/config';
import { CANDIDATES_2026, WOMENS_CANDIDATES_2026, WORLD_BLITZ_2026, WORLD_CHAMPIONSHIP_2026, WORLD_RAPID_2026, type Tournament } from '@/lib/tournaments';
import { pickHome, type HomeEvent, type HomePick } from './pick';

/** The events with pages of their own, made before the elite events published themselves. The open Rapid and Blitz only. */
export const OWN_PAGES: Record<string, Tournament> = {
  'world-blitz-2026': WORLD_BLITZ_2026,
  'world-rapid-2026': WORLD_RAPID_2026,
  'world-championship-2026': WORLD_CHAMPIONSHIP_2026,
  'candidates-2026': CANDIDATES_2026,
  'womens-candidates-2026': WOMENS_CANDIDATES_2026,
};
export const BLITZ = 'world-blitz-2026';
export const WCC = 'world-championship-2026';
export const OLYMPIADS = { 'olympiad-2026': 'open', 'womens-olympiad-2026': 'women' } as const;

const ended = (id: string, endsAt: string, section: HomeEvent['section'], more: Partial<HomeEvent> = {}): HomeEvent =>
  ({ id, section, startsAt: endsAt, endsAt, live: false, over: true, won: true, top: false, charted: false, ...more });

const PAST: HomeEvent[] = [
  ...Object.entries(OWN_PAGES).map(([id, t]) => ended(id, t.endedAt as string, id.startsWith('womens') ? 'women' : 'open', { top: id === BLITZ, charted: Boolean(t.table) })),
  ...Object.entries(OLYMPIADS).map(([id, section]) => ended(id, OLYMPIAD_EVENTS[section].endDate, section)),
];

const fromElite = (e: EventSummary): HomeEvent => ({
  id: e.slug, section: e.section, startsAt: e.startsAt, endsAt: e.endedAt ?? e.endsAt, live: e.live, over: e.over, won: e.over && e.winner,
  // A page can be up before its field is known; without a favorite it has nothing to show here yet.
  top: e.first !== null, charted: e.charted,
});

/** Decided again every hour, and whenever an event changes. */
export async function getHomePick(): Promise<HomePick> {
  'use cache'; // drift-ok: reads the shared list of events, not the database
  cacheLife('hours');
  cacheTag(EVENTS_TAG);
  return pickHome([...(await getEvents()).map(fromElite), ...PAST], Date.now());
}
