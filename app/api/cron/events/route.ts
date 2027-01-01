import { revalidateTag } from 'next/cache';
import { NextRequest, NextResponse, connection } from 'next/server';

import { findPhotos } from '@/lib/events/photos';
import { ANNOUNCED_SEEN, DISCOVERED, EVENTS_TAG, NEXT_LOOK, SCHEDULE_TAG, eventTag, getSchedule } from '@/lib/events/queries';
import { dueNow } from '@/lib/events/schedule';
import { announcedKey } from '@/lib/events/series';
import fideList from '@/lib/events/fide-list.json';
import { lichessSource, patient } from '@/lib/events/source';
import { ensureTables, neonStore } from '@/lib/events/store';
import { SETTLES, discover, nextLook, syncEvents, type EventReport, type SyncDeps } from '@/lib/events/sync';

export const maxDuration = 300;

const PAUSE_MS = 2_500;
/** A pass over a live round ends before the next run; a look for new events may take longer. */
const LIVE_BUDGET_MS = 120_000;
const DISCOVER_BUDGET_MS = 200_000;

/**
 * Runs every 3 minutes, all year (vercel.json). It does something only while a round of a published event is on, and
 * twice a day to look for new events; every other run ends after one look at a cached schedule. See docs/EVENTS.md.
 * Vercel Cron sends CRON_SECRET as a bearer token; without the secret only a development server answers.
 */
export async function GET(req: NextRequest) {
  await connection();
  const secret = process.env.CRON_SECRET;
  const allowed = secret ? req.headers.get('authorization') === `Bearer ${secret}` : process.env.NODE_ENV === 'development';
  if (!allowed) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const now = Date.now();
  try {
    const { windows, lookAt } = await getSchedule();
    const due = dueNow(windows, now);
    // A round being played goes first: new events can wait until it is over.
    const looking = due.length === 0 && now >= lookAt;
    if (due.length === 0 && !looking) return NextResponse.json({ idle: true });

    const stopAt = now + (looking ? DISCOVER_BUDGET_MS : LIVE_BUDGET_MS);
    const deps: SyncDeps = {
      source: patient(lichessSource, stopAt), store: neonStore, photos: findPhotos, now, pause: () => new Promise(resolve => setTimeout(resolve, PAUSE_MS)),
      stopAt, fideList,
    };
    let reports: EventReport[];
    if (looking) {
      await ensureTables();
      await neonStore.putMeta(ANNOUNCED_SEEN, announcedKey());
      try {
        reports = await discover(deps);
      } catch (err) {
        // Lichess refused: what is stored so far is shown, and the look is made again in an hour, not in three minutes.
        console.warn('[events] discovery cut short:', err instanceof Error ? err.message : err);
        await neonStore.putMeta(NEXT_LOOK, String(now + 3_600_000));
        // Which events it had written is not known: all that `discover` looks at. Finished ones stay as they are.
        for (const e of await neonStore.list()) if (Date.parse(e.config.endsAt) > now - SETTLES) revalidateTag(eventTag(e.config.slug), { expire: 0 });
        revalidateTag(EVENTS_TAG, { expire: 0 });
        revalidateTag(SCHEDULE_TAG, { expire: 0 });
        return NextResponse.json({ error: 'discovery cut short' }, { status: 502 });
      }
      await neonStore.putMeta(DISCOVERED, String(now));
      await neonStore.putMeta(NEXT_LOOK, String(nextLook(reports, now)));
    } else reports = await syncEvents(due, deps);

    const changed = reports.filter(r => r.changed);
    for (const r of changed) revalidateTag(eventTag(r.slug), { expire: 0 });
    if (changed.length > 0) revalidateTag(EVENTS_TAG, { expire: 0 });
    if (changed.length > 0 || looking) revalidateTag(SCHEDULE_TAG, { expire: 0 });
    const report = { looking, seconds: Math.round((Date.now() - now) / 1000), reports };
    console.log(`[events] ${JSON.stringify(report)}`);
    return NextResponse.json(report);
  } catch (err) {
    console.error('[events] pass failed:', err instanceof Error ? err.stack : JSON.stringify(err));
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
