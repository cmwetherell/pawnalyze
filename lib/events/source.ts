/** Lichess broadcasts as the sync reads them. The replay test brings recorded ones. */
import { lichessAuth } from '@/lib/live/token';
import { parseGames } from '@/lib/wrb/sources';
import { parseRoundName } from '@/lib/wrb/config';
import type { WrbGame, WrbPlayer, WrbRound } from '@/lib/wrb/types';
import type { Tour } from './eligibility';

const LICHESS = 'https://lichess.org';

export interface FieldEntry extends WrbPlayer { score: number | null; played: number; rank: number | null }
export interface TourRead { tour: Tour; rounds: WrbRound[]; /** Rounds that are not "Round 5": playoffs, mostly. */ others: string[] }

export interface FideRating { title: string | null; classical: number | null; rapid: number | null; blitz: number | null }

export interface EventSource {
  /** Big broadcasts, coming and current. */
  tours(): Promise<Tour[]>;
  tour(id: string): Promise<TourRead>;
  field(id: string): Promise<FieldEntry[]>;
  /** What the newest FIDE list says of one player; null where they have no rating. */
  rating(fideId: number): Promise<FideRating>;
  /** One round, or all of them. */
  games(id: string, rounds: WrbRound[], only?: WrbRound): Promise<WrbGame[]>;
}

async function get(path: string, accept: string, timeoutMs = 15_000): Promise<string> {
  const res = await fetch(`${LICHESS}${path}`, { signal: AbortSignal.timeout(timeoutMs), headers: { 'User-Agent': 'chess-event-sync/1.0', accept, ...lichessAuth() }, cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${path}`);
  return res.text();
}

interface RoundJson { id: string; name: string; startsAt?: number; ongoing?: boolean; finished?: boolean }
interface PlayerJson { name: string; title?: string; rating?: number; fideId?: number; fed?: string; score?: number; played?: number; rank?: number; performances?: Record<string, { rating?: number }> }

export function parseTour(json: { tour: Tour; rounds?: RoundJson[] }): TourRead {
  const rounds: WrbRound[] = [];
  const others: string[] = [];
  for (const r of json.rounds ?? []) {
    const at = parseRoundName(r.name);
    if (at?.stage !== 'swiss') { others.push(r.name); continue; }
    rounds.push({ roundId: r.id, ...at, name: r.name, startsAt: r.startsAt ? new Date(r.startsAt).toISOString() : null, status: r.finished ? 'finished' : r.ongoing ? 'live' : 'scheduled' });
  }
  return { tour: json.tour, rounds, others };
}

export const parseField = (list: PlayerJson[]): FieldEntry[] => list.flatMap(p => (p.fideId ? [{
  fideId: p.fideId, name: p.name, title: p.title ?? null, fed: p.fed ?? 'FID', rating: p.rating ?? 0, performance: Object.values(p.performances ?? {})[0]?.rating ?? null,
  official: null, score: p.score ?? null, played: p.played ?? 0, rank: p.rank ?? null,
}] : []));

/** Games between two known players: an empty board waiting for its pairing is not one. */
export const parseEventGames = (pgn: string, rounds: WrbRound[]): WrbGame[] => parseGames(pgn, rounds).filter(g => g.whiteId !== null && g.blackId !== null);

const PGN = 'pgn?clocks=false&comments=false';

/** FIDE's titles as Lichess writes them. */
const TITLES: Record<string, string> = {
  Grandmaster: 'GM', 'International Master': 'IM', 'FIDE Master': 'FM', 'Candidate Master': 'CM',
  'Woman Grandmaster': 'WGM', 'Woman Intl. Master': 'WIM', 'Woman International Master': 'WIM', 'Woman FIDE Master': 'WFM', 'Woman Candidate Master': 'WCM',
};

/** The three ratings on a player's page at FIDE; an error when it is not such a page. */
export function parseFideProfile(html: string): FideRating {
  const of = (name: string) => new RegExp(`class="profile-${name}[^>]*>[\\s\\S]{0,300}?<p>\\s*([^<]*)</p>`).exec(html)?.[1].trim();
  const [classical, rapid, blitz] = ['standart', 'rapid', 'blitz'].map(of);
  if (classical === undefined || rapid === undefined || blitz === undefined) throw new Error('no ratings on the FIDE page');
  const number = (v: string) => (/^\d{4}$/.test(v) ? Number(v) : null);
  return { title: TITLES[of('info-title') ?? ''] ?? null, classical: number(classical), rapid: number(rapid), blitz: number(blitz) };
}

/** FIDE has its new list first, and Lichess refuses many questions in a row. */
async function fideRating(fideId: number): Promise<FideRating> {
  const res = await fetch(`https://ratings.fide.com/profile/${fideId}`, { signal: AbortSignal.timeout(15_000), headers: { 'User-Agent': 'chess-event-sync/1.0' }, cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status} from FIDE`);
  return parseFideProfile(await res.text());
}

export const lichessSource: EventSource = {
  tours: async () => (await get('/api/broadcast?nb=100', 'application/x-ndjson')).split('\n').filter(Boolean).map(l => (JSON.parse(l) as { tour: Tour }).tour),
  tour: async id => parseTour(JSON.parse(await get(`/api/broadcast/${id}`, 'application/json')) as { tour: Tour; rounds?: RoundJson[] }),
  field: async id => parseField(JSON.parse(await get(`/broadcast/${id}/players`, 'application/json')) as PlayerJson[]),
  rating: async fideId => {
    let refused: string;
    try { return await fideRating(fideId); } catch (err) { refused = err instanceof Error ? err.message : String(err); }
    // Lichess has the same list, some days later. If it fails too, both reasons are in the log.
    try {
      const p = JSON.parse(await get(`/api/fide/player/${fideId}`, 'application/json')) as { title?: string; standard?: number; rapid?: number; blitz?: number };
      return { title: p.title ?? null, classical: p.standard ?? null, rapid: p.rapid ?? null, blitz: p.blitz ?? null };
    } catch (err) {
      throw new Error(`FIDE: ${refused}; Lichess: ${err instanceof Error ? err.message : String(err)}`);
    }
  },
  games: async (id, rounds, only) => parseEventGames(await get(`/api/broadcast/${only ? `round/${only.roundId}` : id}.${PGN}`, 'application/x-chess-pgn', 60_000), rounds),
};

/** What Lichess asks for after a 429. */
const QUIET_MS = 62_000;
const limited = (err: unknown) => err instanceof Error && /HTTP 429/.test(err.message);

/** Asks once more after a minute of quiet when Lichess says there were too many requests, if there is time for it. A rating can wait for the next look. */
export function patient(source: EventSource, stopAt: number): EventSource {
  const twice = <A extends unknown[], T>(ask: (...args: A) => Promise<T>) => async (...args: A): Promise<T> => {
    try {
      return await ask(...args);
    } catch (err) {
      if (!limited(err) || Date.now() + QUIET_MS > stopAt) throw err;
      await new Promise(resolve => setTimeout(resolve, QUIET_MS));
      return ask(...args);
    }
  };
  return { tours: twice(source.tours), tour: twice(source.tour), field: twice(source.field), rating: source.rating, games: twice(source.games) };
}
