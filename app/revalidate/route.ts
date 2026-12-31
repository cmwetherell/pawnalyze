import { revalidateTag } from 'next/cache'
import { NextRequest, NextResponse } from 'next/server'

import { isSlug } from '@/lib/events/eligibility'
import { EVENTS_TAG, eventTag } from '@/lib/events/queries'
import { WRB_EVENTS, wrbTag } from '@/lib/wrb/config'
import type { WrbEvent } from '@/lib/wrb/types'

/**
 * After the database was changed by hand or by a pipeline. `?event=` refreshes one event and nothing else: the address of an
 * elite event ("tata-steel-masters-2027") or a World Rapid or Blitz ("blitz-open"). Without it, the Candidates, the Olympiad and the match.
 */
export async function GET(req: NextRequest) {
  const event = req.nextUrl.searchParams.get('event')
  if (event !== null) {
    if (Object.hasOwn(WRB_EVENTS, event)) revalidateTag(wrbTag(event as WrbEvent), { expire: 0 })
    else if (isSlug(event)) {
      revalidateTag(eventTag(event), { expire: 0 })
      revalidateTag(EVENTS_TAG, { expire: 0 })
    } else return NextResponse.json({ error: 'unknown_event' }, { status: 400 })
    return NextResponse.json({ revalidated: event })
  }

  revalidateTag('sims-candidates_2024', 'max')
  revalidateTag('sims-womens_candidates_2024', 'max')
  revalidateTag('sims-candidates_2026', 'max')
  revalidateTag('sims-womens_candidates_2026', 'max')
  revalidateTag('sims-filtered-candidates_2024', 'max')
  revalidateTag('sims-filtered-womens_candidates_2024', 'max')
  revalidateTag('sims-filtered-candidates_2026', 'max')
  revalidateTag('sims-filtered-womens_candidates_2026', 'max')

  for (const event of ['open', 'women']) {
    revalidateTag(`olympiad-2026-${event}`, 'max')
    revalidateTag(`olympiad-2026-sims-${event}`, 'max')
    revalidateTag(`olympiad-2026-scenario-${event}`, 'max')
    revalidateTag(`olympiad-2026-games-${event}`, 'max')
  }

  // World Chess Championship 2026
  revalidateTag('wcc-2026', 'max')
  revalidateTag('wcc-2026-sims', 'max')
  revalidateTag('wcc-2026-model', 'max')
  revalidateTag('wcc-2026-markets', 'max')

  return NextResponse.json({ revalidated: true })
}
