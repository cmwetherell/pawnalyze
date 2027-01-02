/** Ratings of announced players, from FIDE's list of the month, so that an event starts with the ones that count for it. */
import { monthOf, ratingIn, type FideRating, type PublishedList } from '@/lib/ratings/fide';
import type { SyncDeps } from './sync';
import type { EventClock } from './types';

const KEY = 'fide-ratings';
/** The last month whose list from FIDE was used. */
export const LIST_MONTH = 'fide-list-month';
/** Lichess does not like many questions at once; the rest is read ten minutes later. */
const AT_ONCE = 16;
/** From this day Lichess is asked when there is no list: before, it may still give last month's ratings. */
const LICHESS_FROM = 4;

/** `period` is the month a rating is from. */
export type FideRatings = Record<string, FideRating & { period: string }>;

/** The ratings known for these players. FIDE's list first; then Lichess; then whatever was known before. */
export async function fideRatings(ids: number[], { source, store, now, pause, stopAt }: SyncDeps): Promise<{ ratings: FideRatings; left: number; refused: boolean; note?: string }> {
  if (ids.length === 0) return { ratings: {}, left: 0, refused: false };
  const stored = (await store.meta(KEY)) ?? '{}';
  const ratings = JSON.parse(stored) as FideRatings;
  const month = monthOf(now);
  const notes: string[] = [];
  let list: PublishedList | null = null;
  try {
    list = await source.list(month);
    if (!list) notes.push(`no FIDE list of ${month} yet`);
  } catch (err) {
    notes.push(err instanceof Error ? err.message : String(err));
  }

  const missing: number[] = [];
  for (const id of new Set(ids)) {
    const r = list && ratingIn(list, id);
    // Always taken over: FIDE corrects a list during the month, and Lichess may have answered first.
    if (r) ratings[id] = { ...r, period: month };
    else if (ratings[id]?.period !== month) missing.push(id);
  }
  const ask = list || new Date(now).getUTCDate() >= LICHESS_FROM ? missing : [];
  let read = 0;
  let refused = false;
  try {
    for (const id of ask.slice(0, AT_ONCE)) {
      if (Date.now() > stopAt) break;
      ratings[id] = { ...await source.rating(id), period: month };
      read++;
      await pause();
    }
  } catch (err) {
    // The ratings of the last list do until then.
    refused = true;
    notes.push(err instanceof Error ? err.message : String(err));
  }
  const text = JSON.stringify(ratings);
  if (text !== stored) await store.putMeta(KEY, text);
  if (list && (await store.meta(LIST_MONTH)) !== month) await store.putMeta(LIST_MONTH, month);
  return { ratings, left: ask.length - read, refused, ...(notes.length > 0 && { note: `ratings: ${notes.join('; ')}` }) };
}

/** What replaces the announced title and rating of a player; nothing where the list has none. */
export function ratedAs(ratings: FideRatings, fideId: number, clock: EventClock): { title?: string | null; rating?: number } {
  const r = ratings[fideId];
  if (!r) return {};
  const rating = r[clock];
  return { title: r.title, ...(rating !== null && { rating }) };
}
