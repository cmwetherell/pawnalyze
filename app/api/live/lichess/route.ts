import { NextRequest, NextResponse } from 'next/server';

import { LICHESS } from '@/lib/live/feed';
import { WRB_EVENTS } from '@/lib/wrb/config';
import { getWrbData } from '@/lib/wrb/queries';
import type { WrbEvent } from '@/lib/wrb/types';

export const maxDuration = 30;
const TIMEOUT_MS = 20_000;

const TOUR = /^\/api\/broadcast\/(\w{8})$/;
const ROUND = /^\/api\/broadcast\/(?:-\/-\/(\w{8})|round\/(\w{8})\.pgn)$/;

/** Only the broadcasts this site shows: this is not an open door to Lichess. */
async function isOurs(path: string): Promise<boolean> {
  const tour = TOUR.exec(path)?.[1];
  if (tour) return Object.values(WRB_EVENTS).some(e => e.tours.some(t => t.id === tour));
  const m = ROUND.exec(path);
  if (!m) return false;
  const events = Object.keys(WRB_EVENTS) as WrbEvent[];
  const data = await Promise.all(events.map(getWrbData));
  return data.some(d => d.rounds.some(r => r.roundId === (m[1] ?? m[2])));
}

/**
 * GET /api/live/lichess?path=/api/broadcast/… -> what Lichess answers.
 *
 * Lichess limits how often one address may ask, and a phone shares its address with many others. The CDN keeps each
 * answer for a few seconds, so any number of visitors costs Lichess one request. Failures are never cached.
 */
export async function GET(req: NextRequest) {
  const path = req.nextUrl.searchParams.get('path') ?? '';
  if (!(await isOurs(path))) return NextResponse.json({ error: 'unknown_broadcast' }, { status: 404, headers: { 'Cache-Control': 'public, s-maxage=30' } });
  try {
    const res = await fetch(`${LICHESS}${path}`, { headers: { 'User-Agent': 'pawnalyze.com live' }, signal: AbortSignal.timeout(TIMEOUT_MS), cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return new NextResponse(await res.text(), {
      headers: {
        'Content-Type': path.endsWith('.pgn') ? 'application/x-chess-pgn; charset=utf-8' : 'application/json',
        'Cache-Control': 'public, max-age=0, s-maxage=5, stale-while-revalidate=15, stale-if-error=300',
      },
    });
  } catch (e: unknown) {
    console.error(`[live] Lichess ${path}:`, e instanceof Error ? e.message : String(e));
    return NextResponse.json({ error: 'lichess_unavailable' }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
