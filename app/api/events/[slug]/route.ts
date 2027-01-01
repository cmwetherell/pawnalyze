import { NextResponse } from 'next/server';

import { getEvent } from '@/lib/events/queries';

/** What the page of an event shows, as JSON: for scripts/social/draft.mts. From the shared cache, so it does not wake the database. */
export async function GET(_: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const event = await getEvent((await params).slug);
    return event ? NextResponse.json(event, { headers: { 'Cache-Control': 'public, max-age=0, s-maxage=60' } }) : NextResponse.json({ error: 'no such event' }, { status: 404 });
  } catch {
    return NextResponse.json({ error: 'the event cannot be read' }, { status: 500 });
  }
}
