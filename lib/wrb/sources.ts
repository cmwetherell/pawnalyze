/**
 * Where the World Rapid and Blitz pages get their data: the official Lichess broadcasts (rounds, pairings, results) and
 * chess-results (official ranks and tiebreaks). Both are public and keyless; only the sync cron calls them.
 */
import { lichessAuth } from '@/lib/live/token';
import { WHOLE_STAGE, WRB_EVENTS, parseRoundName, type TourConfig } from './config';
import type { WrbEvent, WrbGame, WrbPlayer, WrbResult, WrbRound } from './types';

const LICHESS = 'https://lichess.org';
const TIMEOUT_MS = 15_000;

/** Lichess sends a round of many boards at its own slow pace. */
const PGN_TIMEOUT_MS = 60_000;

async function get(url: string, accept: string, timeoutMs = TIMEOUT_MS): Promise<Response> {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: { 'User-Agent': 'pawnalyze.com sync', accept, ...(url.startsWith(`${LICHESS}/`) ? lichessAuth() : {}) }, cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
  return res;
}
const json = async <T>(url: string): Promise<T> => (await get(url, 'application/json')).json() as Promise<T>;

interface RoundJson { id: string; name: string; startsAt?: number; ongoing?: boolean; finished?: boolean }

export async function fetchRounds(tour: TourConfig): Promise<WrbRound[]> {
  const { rounds = [] } = await json<{ rounds?: RoundJson[] }>(`${LICHESS}/api/broadcast/${tour.id}`);
  return rounds.flatMap((r): WrbRound[] => {
    const at = parseRoundName(r.name);
    if (!at || (at.stage === 'swiss') !== (tour.stage === 'swiss')) return [];
    return [{
      roundId: r.id, ...at, name: r.name, startsAt: r.startsAt ? new Date(r.startsAt).toISOString() : null,
      status: r.finished ? 'finished' : r.ongoing ? 'live' : 'scheduled',
    }];
  });
}

const RESULTS = new Set<string>(['1-0', '0-1', '1/2-1/2'] satisfies WrbResult[]);

const PGN = 'pgn?clocks=false&comments=false';
const pgnOf = async (path: string) => (await get(`${LICHESS}/api/broadcast/${path}.${PGN}`, 'application/x-chess-pgn', PGN_TIMEOUT_MS)).text();

/** The games of one round: pairings and results from the headers, the moves are not kept. */
export const fetchRoundGames = async (round: WrbRound): Promise<WrbGame[]> => parseGames(await pgnOf(`round/${round.roundId}`), [round]);

export function parseGames(pgn: string, rounds: WrbRound[]): WrbGame[] {
  const byId = new Map(rounds.map(r => [r.roundId, r]));
  const boards = new Map<string, number>();
  /** Games so far of each match, for a round that holds a whole stage: they come in the order they are played. */
  const played = new Map<string, number>();
  return pgn.split(/\n\s*\n(?=\[Event )/).flatMap((text): WrbGame[] => {
    const h: Record<string, string> = {};
    for (const m of text.matchAll(/^\[(\w+) "((?:[^"\\]|\\.)*)"\]\s*$/gm)) h[m[1]] = m[2].replace(/\\(.)/g, '$1');
    const [, roundId, gameId] = /\/([A-Za-z0-9]{8})\/([A-Za-z0-9]{8})$/.exec(h.GameURL ?? '') ?? [];
    const round = byId.get(roundId);
    if (!round || !h.White || !h.Black) return [];
    const board = (boards.get(roundId) ?? 0) + 1;
    boards.set(roundId, board);
    let { number } = round;
    if (number === WHOLE_STAGE) {
      const match = `${roundId}:${[h.WhiteFideId || h.White, h.BlackFideId || h.Black].sort().join(':')}`;
      // Lichess files the first game of the final under the semifinals too: only the first two pairs play one.
      if (round.stage === 'semi' && !played.has(match) && [...played.keys()].filter(k => k.startsWith(`${roundId}:`)).length >= 2) return [];
      number = (played.get(match) ?? 0) + 1;
      played.set(match, number);
    }
    return [{
      gameId, roundId, stage: round.stage, number, board,
      whiteId: Number(h.WhiteFideId) || null, blackId: Number(h.BlackFideId) || null, whiteName: h.White, blackName: h.Black,
      result: RESULTS.has(h.Result) ? h.Result as WrbResult : null,
      ...(RESULTS.has(h.Result) && !/^\s*1\.\s*\S/m.test(text.replace(/^\[.*$/gm, '')) && { unplayed: true as const }),
    }];
  });
}

// ------------------------------------------------------------------ players

interface PlayerJson { name: string; title?: string; rating?: number; fideId?: number; fed?: string; performances?: Record<string, { rating?: number }> }

const decode = (s: string) => s
  .replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ')
  .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
  .replace(/&amp;/g, '&')
  .trim();
const num = (s: string) => Number(s.replace(',', '.'));

export interface OfficialRow { rank: number; name: string; fed: string; rating: number; points: number; buchholzCut1: number; buchholz: number }

/** The ranking table of chess-results. Throws when the page no longer looks as expected, so a bad read never overwrites a good one. */
export function parseChessResults(html: string): { afterRound: number; rows: OfficialRow[] } {
  const afterRound = Number(/Rank after Round (\d+)|Final Ranking after (\d+) Rounds/i.exec(html)?.slice(1).find(Boolean));
  const table = /<table class="CRs1"[\s\S]*?<\/table>/.exec(html)?.[0] ?? ''; // drift-ok: HTML being read, not written
  const [head, ...body] = [...table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(m => [...m[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map(c => decode(c[1])));
  const at = (label: RegExp) => head?.findIndex(h => label.test(h)) ?? -1;
  const col = { rank: at(/^Rk\.?$/), name: at(/^Name$/), fed: at(/^FED$/), rating: at(/^Rtg/), points: at(/^Pts/), tb1: at(/^TB1$/), tb2: at(/^TB2$/) };
  if (!Number.isInteger(afterRound) || Object.values(col).some(i => i < 0)) throw new Error('chess-results: unexpected ranking page');
  const rows = body.flatMap((c): OfficialRow[] => {
    const row = { rank: num(c[col.rank]), name: c[col.name], fed: c[col.fed], rating: num(c[col.rating]), points: num(c[col.points]), buchholzCut1: num(c[col.tb1]), buchholz: num(c[col.tb2]) };
    return Number.isFinite(row.rank) && Number.isFinite(row.points) ? [row] : [];
  });
  if (rows.length < 20) throw new Error(`chess-results: only ${rows.length} rows`);
  return { afterRound, rows };
}

/** Same person on both sites: letters only, whatever the order, commas or spacing. */
const nameKey = (name: string) => name.normalize('NFD').replace(/[^\p{L} ,-]/gu, '').toLowerCase().split(/[\s,-]+/).filter(Boolean).sort().join(' ');

export async function fetchPlayers(event: WrbEvent): Promise<{ players: WrbPlayer[]; unmatched: string[]; error: string | null }> {
  const cfg = WRB_EVENTS[event];
  const list = await json<PlayerJson[]>(`${LICHESS}/broadcast/${cfg.tours[0].id}/players`);
  let official: ReturnType<typeof parseChessResults> | null = null;
  let error: string | null = null;
  try {
    official = parseChessResults(await (await get(`${cfg.chessResults}?lan=1&art=1&zeilen=99999`, 'text/html')).text());
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }
  const left = [...(official?.rows ?? [])];
  /** Exact name first; then a cut-off name (chess-results shortens long ones) with the same rating and federation. */
  const take = (p: PlayerJson): OfficialRow | undefined => {
    const key = nameKey(p.name);
    let i = left.findIndex(r => nameKey(r.name) === key);
    if (i < 0) i = left.findIndex(r => r.rating === p.rating && r.fed === p.fed && nameKey(r.name)[0] === key[0]);
    return i < 0 ? undefined : left.splice(i, 1)[0];
  };
  const players = list.flatMap((p): WrbPlayer[] => {
    if (!p.fideId) return [];
    const o = take(p);
    return [{
      fideId: p.fideId, name: p.name, title: p.title ?? null, fed: p.fed ?? 'FID', rating: p.rating ?? o?.rating ?? 0,
      performance: Object.values(p.performances ?? {})[0]?.rating ?? null,
      official: o && official ? { rank: o.rank, points: o.points, afterRound: official.afterRound, buchholzCut1: o.buchholzCut1, buchholz: o.buchholz } : null,
    }];
  });
  return { players, unmatched: left.map(r => r.name), error };
}
