import { NextResponse, connection } from 'next/server';

import { getHealth } from '@/lib/events/queries';

/** What the events pipeline knows, and what is wrong with it: `error` needs a fix, `todo` a hand. Nothing here is secret. */
export async function GET() {
  await connection();
  try {
    const health = await getHealth(Date.now());
    const problems = [...health.ratings.problems, ...health.events.flatMap(e => e.problems)];
    return NextResponse.json({ ok: !problems.some(p => p.level === 'error'), errors: problems.filter(p => p.level === 'error').length, todos: problems.filter(p => p.level === 'todo').length, ...health }, { headers: { 'Cache-Control': 'public, max-age=0, s-maxage=60' } });
  } catch {
    return NextResponse.json({ ok: false, error: 'the database cannot be read' }, { status: 500 });
  }
}
