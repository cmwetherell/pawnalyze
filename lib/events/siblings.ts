import type { EventConfig } from './types';

/** The tournaments played next to an event: the same one for the other section or at the other speed. */
export interface Sibling { slug: string; label: string }

type Named = Pick<EventConfig, 'slug' | 'name' | 'section' | 'clock' | 'startsAt'>;

const WEEK = 7 * 86_400_000;
/** "Tata Steel India Women’s Blitz 2027" and "Tata Steel India Rapid 2027" are both "tata steel india 2027". */
const familyOf = ({ name }: Named) => name.toLowerCase().replace(/\b(women(['’]?s)?|men(['’]?s)?|open|classical|rapid|blitz)(?![\w’'])/g, ' ').replace(/\s+/g, ' ').trim();
const CLOCKS = ['classical', 'rapid', 'blitz'];

/** All of them with the event itself, open before women's; empty when it stands alone or two could not be told apart. */
export function siblingsOf(event: Named, all: Named[]): Sibling[] {
  const family = all
    .filter(e => familyOf(e) === familyOf(event) && Math.abs(Date.parse(e.startsAt) - Date.parse(event.startsAt)) <= WEEK)
    .sort((a, b) => a.section.localeCompare(b.section) || CLOCKS.indexOf(a.clock) - CLOCKS.indexOf(b.clock));
  const sections = new Set(family.map(e => e.section)).size > 1;
  const clocks = new Set(family.map(e => e.clock)).size > 1;
  const labelOf = ({ section, clock }: Named) => {
    if (!clocks) return section === 'women' ? 'Women' : 'Open';
    return sections && section === 'women' ? `Women’s ${clock}` : clock[0].toUpperCase() + clock.slice(1);
  };
  const out = family.map(e => ({ slug: e.slug, label: labelOf(e) }));
  return out.length > 1 && new Set(out.map(s => s.label)).size === out.length ? out : [];
}
