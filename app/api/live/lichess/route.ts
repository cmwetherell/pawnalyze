import { NextRequest, NextResponse } from 'next/server';

import { LICHESS, QUIET_MS } from '@/lib/live/lichess';
import { lichessAuth } from '@/lib/live/token';
import { WRB_EVENTS } from '@/lib/wrb/config';
import { getEvent, getEvents } from '@/lib/events/queries';
import { getWrbData } from '@/lib/wrb/queries';
import type { WrbEvent } from '@/lib/wrb/types';

export const maxDuration = 30;
const TIMEOUT_MS = 20_000;

const TOUR = /^\/api\/broadcast\/(\w{8})$/;
const ROUND = /^\/api\/broadcast\/(?:-\/-\/(\w{8})|round\/(\w{8})\.pgn)$/;

/** Kept by the running function, which serves many visitors: the last good answers, and when Lichess may be asked again. */
const last = new Map<string, { at: number; body: string }>();
let quietUntil = 0;
const KEEP_MS = 5 * 60_000;

const answer = (path: string, body: string, seconds: number) => new NextResponse(body, {
  headers: {
    'Content-Type': path.endsWith('.pgn') ? 'application/x-chess-pgn; charset=utf-8' : 'application/json',
    'Cache-Control': `public, max-age=0, s-maxage=${seconds}, stale-while-revalidate=20`,
  },
});

/** Only the broadcasts this site shows: this is not an open door to Lichess. */
async function isOurs(path: string): Promise<boolean> {
  const tour = TOUR.exec(path)?.[1];
  const elite = await Promise.all((await getEvents()).map(e => getEvent(e.slug)));
  if (tour) return Object.values(WRB_EVENTS).some(e => e.tours.some(t => t.id === tour)) || elite.some(e => e?.record.config.tourId === tour);
  const m = ROUND.exec(path);
  if (!m) return false;
  if (elite.some(e => e?.record.rounds.some(r => r.roundId === (m[1] ?? m[2])))) return true;
  const events = Object.keys(WRB_EVENTS) as WrbEvent[];
  const data = await Promise.all(events.map((e) => getWrbData(e)));
  return data.some(d => d.rounds.some(r => r.roundId === (m[1] ?? m[2])));
}

/**
 * GET /api/live/lichess?path=/api/broadcast/… -> what Lichess answers.
 *
 * For visitors Lichess refuses (lib/live/lichess.ts): it limits how often one address may ask. This site has that limit
 * too, so the CDN keeps each answer for some seconds, and after a refusal Lichess gets its minute of quiet: until then the
 * last good answer is given again, or a short-lived "not found", which the CDN also keeps.
 */
export async function GET(req: NextRequest) {
  const path = req.nextUrl.searchParams.get('path') ?? '';
  if (!(await isOurs(path))) return NextResponse.json({ error: 'unknown_broadcast' }, { status: 404, headers: { 'Cache-Control': 'public, s-maxage=30' } });
  try {
    if (Date.now() < quietUntil) throw new Error('quiet');
    const res = await fetch(`${LICHESS}${path}`, { headers: { 'User-Agent': 'pawnalyze.com live', ...lichessAuth() }, signal: AbortSignal.timeout(TIMEOUT_MS), cache: 'no-store' });
    if (res.status === 429) quietUntil = Date.now() + QUIET_MS;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.text();
    last.set(path, { at: Date.now(), body });
    return answer(path, body, 8);
  } catch (e: unknown) {
    const why = e instanceof Error ? e.message : String(e);
    if (why !== 'quiet') console.error(`[live] Lichess ${path}: ${why}`);
    const old = last.get(path);
    if (old && Date.now() - old.at < KEEP_MS) return answer(path, old.body, 10);
    return NextResponse.json({ error: 'lichess_unavailable' }, { status: 404, headers: { 'Cache-Control': 'public, max-age=0, s-maxage=15' } });
  }
}
