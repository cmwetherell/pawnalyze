import type { EventRecord } from './types';

const SITE = 'https://www.pawnalyze.com';

/** The day of the last round that was begun; null before round 1, when nothing tells how old the page is. */
export function lastPlayed({ rounds }: Pick<EventRecord, 'rounds'>): string | null {
  const days = rounds.filter(r => r.status !== 'scheduled' && r.startsAt).map(r => new Date(r.startsAt as string).toISOString().slice(0, 10));
  return days.sort().at(-1) ?? null;
}

/** Each event and its players. Addresses are made of slugs and numbers, so nothing needs escaping. */
export function eventsSitemap(records: Pick<EventRecord, 'config' | 'players' | 'rounds'>[]): string {
  const urls = records.flatMap(record => {
    const page = `${SITE}/simulations/${record.config.slug}`;
    const day = lastPlayed(record);
    return [page, ...record.players.map(p => `${page}/players/${p.fideId}`)].map(loc => `<url><loc>${loc}</loc>${day ? `<lastmod>${day}</lastmod>` : ''}</url>`);
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`;
}
