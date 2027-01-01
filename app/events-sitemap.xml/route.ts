import { getEvent, getEvents } from '@/lib/events/queries';
import { eventsSitemap } from '@/lib/events/sitemap';

/** The pages the build does not know about: events are added while the site is running. Reads only what their pages keep in the shared cache. */
export async function GET() {
  const events = await Promise.all((await getEvents()).map(e => getEvent(e.slug)));
  return new Response(eventsSitemap(events.flatMap(e => e?.record ?? [])), { headers: { 'Content-Type': 'application/xml' } });
}
