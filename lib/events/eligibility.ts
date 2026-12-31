/** Which broadcasts are elite events, and what kind of event each one is. Pure: everything comes in as arguments. */
import { SERIES } from './series';
import type { EventClock, EventConfig, EventState } from './types';

export interface TourInfo { format?: string; tc?: string; fideTC?: string; location?: string; website?: string }
export interface Tour { id: string; name: string; tier?: number; info?: TourInfo; dates?: number[] }

/** "Several players over 2700", and the like among women. */
export const ELITE = { players: 3, open: 2700, women: 2500 };
/** Lichess marks the big events; below this nothing is worth a request. */
export const MIN_TIER = 4;

const ONLINE = /lichess\.org|chess\.com|\bonline\b|\binternet\b/i;
const TEAM = /\bteams?\b|league|liga\b|bundesliga|olympiad|club cup|4ncl|superleague|allsvenskan/i;
const JUNIOR = /\bU-?\d{1,2}\b|\bunder[- ]\d{1,2}\b|junior|youth|cadet|senior|amateur|veteran/i;
const SIDE = /\bU-?\d{4}\b|futures|\bfriends\b|simul/i;

/** Worth looking at the field: an event over the board between single players at the top level. */
export function isCandidate(t: Tour): boolean {
  if ((t.tier ?? 0) < MIN_TIER || !t.dates?.length) return false;
  if (ONLINE.test(t.info?.location ?? '')) return false;
  return ![TEAM, JUNIOR, SIDE].some(re => re.test(t.name)) && !TEAM.test(t.info?.format ?? '');
}

export const seriesOf = (name: string) => SERIES.find(s => s.match.test(name));
export const isWomen = (name: string) => /\bwom[ae]n('?s)?\b|\bgirls\b|\bfemale\b/i.test(name);

export function isElite(name: string, ratings: number[]): boolean {
  if (seriesOf(name)?.always) return true;
  const bar = isWomen(name) ? ELITE.women : ELITE.open;
  return ratings.filter(r => r >= bar).length >= ELITE.players;
}

const WORDS: Record<string, string> = { '&': ' and ', '’': '', "'": '' };
export const slugOf = (name: string) => name.replace(/[&’']/g, c => WORDS[c]).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);

/** "Tata Steel Chess 2026 | Masters" to "Tata Steel Chess Masters 2026"; the section "Open" is left out. */
export function eventName(tour: string): string {
  const [event, ...rest] = tour.split('|').map(s => s.trim());
  const section = rest.filter(s => !/^open$/i.test(s)).join(' ');
  const year = /\b(20\d\d)\b/.exec(event)?.[1];
  const base = event.replace(/\b20\d\d\b/, '').replace(/^FIDE\s+/i, '').replace(/\s+/g, ' ').replace(/\s*[-–:]\s*$/, '').trim();
  return [base, section, year].filter(Boolean).join(' ');
}

const clockOf = (t: Tour): EventClock => (t.info?.fideTC === 'blitz' ? 'blitz' : t.info?.fideTC === 'rapid' ? 'rapid' : 'classical');

/** The event behind a broadcast. `rounds` counts its numbered rounds, `players` its field (0 when unknown). */
export function classify(t: Tour, { rounds, players }: { rounds: number; players: number }): { config: EventConfig; state: EventState; reason: string | null } {
  const format = t.info?.format ?? '';
  const series = seriesOf(t.name);
  const robin = /round[- ]?robin|all[- ]play[- ]all/i.test(format);
  const swiss = /swiss/i.test(format);
  const cycles = /double/i.test(format) ? 2 : 1;
  const said = Number(/(\d{1,2})[- ]rounds?\b/i.exec(format)?.[1]) || 0;
  const size = Number(/(\d{1,2})[- ]players?\b/i.exec(format)?.[1]) || players;
  const total = robin && size > 1 ? (size % 2 ? size : size - 1) * cycles : said || rounds;
  const first = t.dates?.[0] ?? Date.now();
  const last = t.dates?.at(-1) ?? first;
  const name = eventName(t.name);
  const config: EventConfig = {
    slug: slugOf(name), name, section: isWomen(t.name) ? 'women' : 'open', kind: robin ? 'round-robin' : 'swiss', cycles: robin ? cycles : 1, rounds: total,
    clock: clockOf(t), timeControl: t.info?.tc ?? '', location: t.info?.location ?? '', website: /^https:\/\//.test(t.info?.website ?? '') ? t.info?.website as string : null,
    startsAt: new Date(first).toISOString(), endsAt: new Date(last).toISOString(),
    spots: series?.spots ?? null, playoff: series?.playoff ?? robin, tourId: t.id, winner: null,
  };
  const mixed = /knock-?out|play-?offs?|\bfinals?\b|\bmatch\b|elimination|triple|quadruple/i.test(format);
  const problem = series?.needsWork
    ?? (robin === swiss || mixed ? `the format is "${format || 'not given'}"` : null)
    ?? (total < 3 || total > 30 ? `${total} rounds` : null)
    // More numbered rounds than the format has: something else is played too.
    ?? (rounds > total ? `${rounds} rounds are listed, ${total} expected` : null);
  return { config, state: problem ? 'needs-work' : 'published', reason: problem };
}
