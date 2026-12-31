/**
 * Player photos without anyone picking them: FIDE ID to Wikidata, its picture on Wikimedia Commons, and the license from
 * Commons itself. Only CC BY, CC BY-SA, CC0 and public domain are used. Cut-outs made by hand (lib/wrb/photos) come first.
 */
import { WRB_PHOTOS } from '@/lib/wrb/photos';
import type { EventPhoto } from './types';

const AGENT = { 'User-Agent': 'chess-event-photos/1.0' };
const TIMEOUT_MS = 20_000;
const WIDTH = 960;

export const handmade = (fideId: number): EventPhoto | undefined => (WRB_PHOTOS[fideId] ? { ...WRB_PHOTOS[fideId], cutout: true } : undefined);

const text = (html: string | undefined) => (html ?? '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&(?:nbsp|#160);/g, ' ').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, ' ').trim(); // drift-ok: HTML entities

interface CommonsPage { title: string; imageinfo?: { thumburl?: string; thumbwidth?: number; thumbheight?: number; descriptionurl: string; extmetadata?: Record<string, { value: string } | undefined> }[] }

/** Hosts next.config.mjs lets the image optimizer read. */
const IMAGES = /^https:\/\/(upload|thumb)\.wikimedia\.org\/wikipedia\/commons\//;
const FREE = /^(CC BY(-SA)? \d\.\d|CC0|Public domain)/i;

export function photoOf(page: CommonsPage, name: string): EventPhoto | null {
  const info = page.imageinfo?.[0];
  const meta = info?.extmetadata ?? {};
  const license = text(meta.LicenseShortName?.value);
  const src = info?.thumburl?.replace(/\?.*$/, '');
  if (!info || !src || !IMAGES.test(src) || !FREE.test(license) || !info.descriptionurl.startsWith('https://commons.wikimedia.org/')) return null;
  const author = text(meta.Artist?.value).slice(0, 80);
  const licenseUrl = text(meta.LicenseUrl?.value).replace(/^http:/, 'https:');
  // CC BY without a name or a license page cannot be credited.
  const open = /^(CC0|Public)/i.test(license);
  if (!open && (!author || !licenseUrl.startsWith('https://'))) return null;
  return {
    src, alt: name, author: author || 'Unknown author', license, licenseUrl: licenseUrl.startsWith('https://') ? licenseUrl : info.descriptionurl, sourceUrl: info.descriptionurl,
    title: page.title.replace(/^File:/, '').replace(/\.\w+$/, ''), modified: 'Changes: cropped, shown in black and white', width: info.thumbwidth ?? WIDTH, height: info.thumbheight ?? WIDTH, cutout: false,
  };
}

/** Photos for these players, by FIDE ID; those without a free one are left out. */
export async function findPhotos(players: { fideId: number; name: string }[]): Promise<Record<string, EventPhoto>> {
  const out: Record<string, EventPhoto> = {};
  const wanted = players.filter(p => !handmade(p.fideId)).slice(0, 40);
  if (wanted.length === 0) return out;
  const query = `SELECT ?id ?img WHERE { VALUES ?id { ${wanted.map(p => `"${p.fideId}"`).join(' ')} } ?p wdt:P1440 ?id ; wdt:P18 ?img . }`;
  const found = await fetch(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query)}`, { headers: AGENT, signal: AbortSignal.timeout(TIMEOUT_MS), cache: 'no-store' });
  if (!found.ok) throw new Error(`Wikidata: HTTP ${found.status}`);
  const { results } = await found.json() as { results: { bindings: { id: { value: string }; img: { value: string } }[] } };
  const files = new Map<string, string>();
  for (const b of results.bindings) if (!files.has(b.id.value)) files.set(b.id.value, decodeURIComponent(b.img.value.split('/').at(-1) as string).replaceAll('_', ' '));
  if (files.size === 0) return out;
  const url = `https://commons.wikimedia.org/w/api.php?action=query&format=json&formatversion=2&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=${WIDTH}&titles=${encodeURIComponent([...new Set(files.values())].map(f => `File:${f}`).join('|'))}`;
  const res = await fetch(url, { headers: AGENT, signal: AbortSignal.timeout(TIMEOUT_MS), cache: 'no-store' });
  if (!res.ok) throw new Error(`Commons: HTTP ${res.status}`);
  const { query: answer } = await res.json() as { query?: { pages?: CommonsPage[] } };
  const byTitle = new Map((answer?.pages ?? []).map(p => [p.title.replace(/^File:/, ''), p]));
  for (const p of wanted) {
    const page = byTitle.get(files.get(String(p.fideId)) ?? '');
    const photo = page && photoOf(page, p.name);
    if (photo) out[p.fideId] = photo;
  }
  return out;
}
