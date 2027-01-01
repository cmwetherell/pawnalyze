import { OG_SIZE, eventOgImage } from '@/lib/events/ogImage';
import { getEvents } from '@/lib/events/queries';

export const alt = 'The players at the top of the event, with their chances to win or their results';
export const size = OG_SIZE;
export const contentType = 'image/png';

/** With these the card is a page like any other: kept until the event's tag is cleared, not drawn for every visitor. */
export async function generateStaticParams() {
  const events = await getEvents();
  return events.length ? events.slice(0, 6).map(e => ({ event: e.slug })) : [{ event: '-' }];
}

export default async function Image({ params }: { params: Promise<{ event: string }> }) {
  return eventOgImage((await params).event);
}
