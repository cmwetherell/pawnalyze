import { revalidateTag } from 'next/cache';
import { NextRequest, NextResponse, connection } from 'next/server';

import { wrbTag } from '@/lib/wrb/config';
import { syncAll } from '@/lib/wrb/sync';

export const maxDuration = 300;

/**
 * Ran every 3 minutes on the closing day of the 2026 World Rapid and Blitz Championships; no longer scheduled. See lib/wrb/sync.ts.
 * It does nothing once both blitz champions are known, or after SYNC_ENDS_AT. Vercel Cron sends CRON_SECRET as a bearer
 * token; without the secret in the environment only a development server answers.
 */
export async function GET(req: NextRequest) {
  await connection();
  const secret = process.env.CRON_SECRET;
  const allowed = secret ? req.headers.get('authorization') === `Bearer ${secret}` : process.env.NODE_ENV === 'development';
  if (!allowed) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  try {
    const report = await syncAll();
    // The next visitor gets the new results, not the ones from before.
    for (const e of report.events) if (e.changed) revalidateTag(wrbTag(e.event), { expire: 0 });
    console.log(`[wrb] ${JSON.stringify(report)}`);
    return NextResponse.json(report);
  } catch (err) {
    console.error('[wrb] sync failed:', err instanceof Error ? err.stack : JSON.stringify(err));
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
