import { eventHref, getEvents } from '@/lib/events/queries';

const SITE = 'https://www.pawnalyze.com';

/** The pages the build does not know about: events are added while the site is running. */
export async function GET() {
  const urls = (await getEvents()).map(e => `<url><loc>${SITE}${eventHref(e.slug)}</loc></url>`);
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`, { headers: { 'Content-Type': 'application/xml' } });
}
