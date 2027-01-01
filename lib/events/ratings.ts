/** Ratings of announced players, read again when FIDE's list for the month is out, so that an event starts with the ones that count for it. */
import type { FideRating } from './source';
import type { SyncDeps } from './sync';
import type { EventClock } from './types';

const KEY = 'fide-ratings';
/** Lichess does not like many questions at once; the rest is read ten minutes later. */
const AT_ONCE = 16;

export type FideRatings = Record<string, FideRating & { period: string }>;

/** FIDE's list of one month for the announced players, kept in the repository: FIDE does not answer our server. */
export interface FideList { month: string; players: Record<string, FideRating> }

/** FIDE's list comes on the 1st. Lichess can take a few days to bring it in, so it is read a second time from the 4th. */
export function periodOf(now: number): string {
  const d = new Date(now);
  return `${d.toISOString().slice(0, 7)}${d.getUTCDate() < 4 ? 'a' : 'b'}`;
}

/** The ratings known for these players, after reading some of those that are out of date. */
export async function fideRatings(ids: number[], { source, store, now, pause, stopAt, fideList }: SyncDeps): Promise<{ ratings: FideRatings; left: number; note?: string }> {
  const ratings = JSON.parse((await store.meta(KEY)) ?? '{}') as FideRatings;
  const period = periodOf(now);
  // What the repository holds of this month's list is final and needs no question.
  const final = `${period.slice(0, 7)}b`;
  const held = fideList?.month === period.slice(0, 7) ? fideList.players : {};
  // It also replaces what Lichess said on the first days, which may still be last month's list.
  const unread = [...new Set(ids)].filter(id => ratings[id]?.period !== final && (held[id] || ratings[id]?.period !== period));
  for (const id of unread) if (held[id]) ratings[id] = { ...held[id], period: final };
  const old = unread.filter(id => !held[id]);
  let read = 0;
  let note: string | undefined;
  try {
    for (const id of old.slice(0, AT_ONCE)) {
      if (Date.now() > stopAt) break;
      ratings[id] = { ...await source.rating(id), period };
      read++;
      await pause();
    }
  } catch (err) {
    // The ratings of the last list do until then.
    note = `ratings: ${err instanceof Error ? err.message : String(err)}`;
  }
  if (read > 0 || old.length < unread.length) await store.putMeta(KEY, JSON.stringify(ratings));
  return { ratings, left: old.length - read, note };
}

/** What replaces the announced title and rating of a player; nothing where the list has none. */
export function ratedAs(ratings: FideRatings, fideId: number, clock: EventClock): { title?: string | null; rating?: number } {
  const r = ratings[fideId];
  if (!r) return {};
  const rating = r[clock];
  return { title: r.title, ...(rating !== null && { rating }) };
}
