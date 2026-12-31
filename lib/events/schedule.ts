/** When an event is worth asking Lichess about. Pure. */
import type { WrbRound } from '@/lib/wrb/types';
import type { EventClock } from './types';

const MIN = 60_000;
/** Pairings go up and rounds are opened shortly before the start. */
const BEFORE = 20 * MIN;
/** A round is over by then; one that Lichess never closes does not keep the sync awake. */
const LASTS: Record<EventClock, number> = { classical: 9 * 60 * MIN, rapid: 2.5 * 60 * MIN, blitz: 90 * MIN };
/** Minutes between two passes. The job itself runs every 3. */
const EVERY: Record<EventClock, number> = { classical: 6, rapid: 3, blitz: 3 };
/** Between two looks for new events, fields and pairings, which also puts later corrections right. */
export const DISCOVER_EVERY = 12 * 60 * MIN;

export interface Window { slug: string; clock: EventClock; from: number; to: number }

/** The rounds still to be finished, as spans of time. A round without a start ("after the previous one") follows on from the last known one. */
export function windowsOf(slug: string, clock: EventClock, rounds: Pick<WrbRound, 'startsAt' | 'status' | 'number'>[]): Window[] {
  let start: number | null = null;
  let waiting = 0;
  return [...rounds].sort((a, b) => a.number - b.number).flatMap(r => {
    if (r.startsAt) { start = Date.parse(r.startsAt); waiting = 0; } else waiting++;
    if (r.status === 'finished' || start === null) return [];
    return [{ slug, clock, from: start - BEFORE, to: start + LASTS[clock] * (waiting + 1) }];
  });
}

/** The events to sync at this moment. */
export function dueNow(windows: Window[], now: number): string[] {
  const tick = Math.floor(now / (3 * MIN));
  return [...new Set(windows.filter(w => w.from <= now && now <= w.to && tick % (EVERY[w.clock] / 3) === 0).map(w => w.slug))];
}
