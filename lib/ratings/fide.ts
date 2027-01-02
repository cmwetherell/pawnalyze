/**
 * FIDE's monthly rating lists: reading the text files, and deciding whether a new list can be trusted. Pure.
 * scripts/ratings/fide.mts downloads the files and publishes the result; the site reads only what was published.
 */

export type Clock = 'classical' | 'rapid' | 'blitz';
export const CLOCKS: Clock[] = ['classical', 'rapid', 'blitz'];

export interface FideRating { title: string | null; classical: number | null; rapid: number | null; blitz: number | null }

/** What is published for a month. A player is [title, classical, rapid, blitz]; null where they have no rating. */
export interface PublishedList {
  v: 1;
  month: string;
  /** When FIDE wrote the newest of the three files. */
  modified: string;
  /** Players in each of FIDE's files, to compare with the next month. */
  rows: Record<Clock, number>;
  players: Record<string, [string | null, number | null, number | null, number | null]>;
}

export const monthOf = (now: number): string => new Date(now).toISOString().slice(0, 7);

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
/** 2027-01 as FIDE writes it in the heading and the file name: JAN27. */
export const stampOf = (month: string): string => `${MONTHS[Number(month.slice(5)) - 1]}${month.slice(2, 4)}`;

export interface Row { id: number; name: string; woman: boolean; title: string | null; rating: number }

/** Columns are found by their headings, so a moved column is followed and a missing one is an error. */
export function rowReader(heading: string, month: string): (line: string) => Row {
  const at = (name: string) => { const i = heading.indexOf(name); if (i < 0) throw new Error(`no column "${name}" in the heading: ${heading.trim()}`); return i; };
  if (at('ID Number') !== 0) throw new Error('the list does not begin with the ID');
  const [name, fed, sex, tit, wtit, otit, rating, games] = ['Name', 'Fed', 'Sex', 'Tit', 'WTit', 'OTit', stampOf(month), 'Gms'].map(at);
  return line => {
    const id = Number(line.slice(0, name));
    const value = Number(line.slice(rating, games));
    if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(value) || value < 1000 || value > 3000) throw new Error(`not a row of the list: ${line.trimEnd()}`);
    return { id, name: line.slice(name, fed).trim(), woman: line[sex] === 'F', title: line.slice(tit, wtit).trim() || line.slice(wtit, otit).trim() || null, rating: value };
  };
}

/** Strong enough for the site to need them one day; a player below this comes in by being announced. */
export const isStrong = (r: Row): boolean => r.rating >= (r.woman ? 2200 : 2400);

const ROWS: Record<Clock, number> = { classical: 400_000, rapid: 350_000, blitz: 220_000 };

/** Why a list must not be published; empty when it may be. `before` is the last month's list, if one was published. */
export function faultsOf(list: PublishedList, before: PublishedList | null): string[] {
  const out: string[] = [];
  for (const [i, clock] of CLOCKS.entries()) {
    const rows = list.rows[clock];
    if (rows < ROWS[clock]) out.push(`only ${rows} players in the ${clock} list`);
    if (!before) continue;
    if (rows < before.rows[clock] * 0.97) out.push(`${clock}: ${rows} players, ${before.rows[clock]} the month before`);
    const pairs = Object.entries(before.players).flatMap(([id, p]) => (p[i + 1] === null ? [] : [[p[i + 1] as number, list.players[id]?.[i + 1] ?? null] as const]));
    const kept = pairs.filter((p): p is readonly [number, number] => p[1] !== null);
    if (kept.length < pairs.length * 0.98) out.push(`${clock}: ${pairs.length - kept.length} of ${pairs.length} strong players are missing`);
    const jumps = kept.filter(([a, b]) => Math.abs(a - b) > 100).length;
    if (jumps > kept.length * 0.01) out.push(`${clock}: ${jumps} of ${kept.length} strong players moved by more than 100 points`);
    if (kept.length > 500 && list.month !== before.month && kept.filter(([a, b]) => a !== b).length < kept.length * 0.05) out.push(`${clock}: nearly the same as the month before`);
  }
  return out;
}

const plain = (s: string) => s.normalize('NFD').replace(/[^a-z ]/gi, '').toLowerCase().split(' ').filter(w => w.length > 2);
/** Announced players who are not on any list, or are there under another name: most likely a wrong FIDE ID. */
export function doubtsOf(list: PublishedList, names: Map<number, string>, announced: { fideId: number; name: string }[]): string[] {
  return announced.flatMap(({ fideId, name }) => {
    const there = names.get(fideId);
    if (!there || !list.players[fideId]) return [`${name} (${fideId}) is on none of the lists`];
    return plain(name).some(w => plain(there).includes(w)) ? [] : [`${fideId} is ${there} at FIDE, announced as ${name}`];
  });
}

const isRating = (v: unknown) => v === null || (Number.isInteger(v) && (v as number) >= 1000 && (v as number) <= 3000);
/** The site's own check of what it downloaded: the right month, and the right shape. */
export function readPublished(json: unknown, month: string): PublishedList {
  const l = json as PublishedList | null;
  if (l?.v !== 1 || l.month !== month || typeof l.players !== 'object' || l.players === null) throw new Error(`not the FIDE list of ${month}`);
  const all = Object.values(l.players);
  if (all.length < 1000 || !all.every(p => Array.isArray(p) && p.length === 4 && (p[0] === null || typeof p[0] === 'string') && p.slice(1).every(isRating))) throw new Error(`the FIDE list of ${month} is damaged`);
  return l;
}

export const ratingIn = (list: PublishedList, fideId: number): FideRating | null => {
  const p = list.players[fideId];
  return p ? { title: p[0], classical: p[1], rapid: p[2], blitz: p[3] } : null;
};
