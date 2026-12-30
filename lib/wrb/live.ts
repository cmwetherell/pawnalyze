/** What the live blitz page reads from Lichess in the visitor's browser: the rounds of a section, and the boards of one round. */
import { LICHESS, relayed } from '@/lib/live/feed';
import { Store, sleep, withTimeout } from '@/lib/live/store';
import { KNOCKOUT_GAMES, WHOLE_STAGE, parseRoundName } from './config';
import type { WrbStage } from './types';

/** Lichess asks clients to wait a full minute after a 429. */
const RATE_LIMIT_MS = 65_000;

export interface PollSnapshot<T> { data: T | null; failed: boolean }

/** Reads one or more JSON addresses now and then again and again, not while the tab is hidden; keeps the last good answer. */
export class PollStore<T> extends Store<PollSnapshot<T>> {
  private ctl: AbortController | null = null;
  constructor(
    private readonly paths: string[],
    private readonly parse: (json: unknown[]) => T,
    /** Until the next read; null when there is nothing more to come. */
    private readonly wait: (data: T) => number | null,
  ) { super({ data: null, failed: false }); }

  start() {
    if (this.ctl) return;
    const ctl = new AbortController();
    this.ctl = ctl;
    void this.run(ctl.signal);
  }
  stop() { this.ctl?.abort(); this.ctl = null; }

  private async run(signal: AbortSignal) {
    while (!signal.aborted) {
      let next = 15_000;
      if (document.hidden && this.getSnapshot().data !== null) next = 2_000;
      else {
        try {
          const json = await Promise.all(this.paths.map(async path => {
            const get = (url: string) => fetch(url, { headers: { accept: 'application/json' }, signal: withTimeout(signal, 15_000), cache: 'no-store' });
            // Through this site, so a visitor whose address Lichess limits still sees the games; straight from Lichess if that fails.
            const own = await get(relayed(path)).catch(() => null);
            if (own?.ok) return own.json() as Promise<unknown>;
            const res = await get(`${LICHESS}${path}`);
            if (res.status === 429) next = RATE_LIMIT_MS;
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.json() as Promise<unknown>;
          }));
          const data = this.parse(json);
          const prev = this.getSnapshot();
          if (prev.failed || JSON.stringify(prev.data) !== JSON.stringify(data)) this.set({ data, failed: false });
          const wait = this.wait(data);
          if (wait === null) return;
          next = wait;
        } catch {
          if (!signal.aborted) this.patch({ failed: true });
        }
      }
      await sleep(next, signal);
    }
  }
}

export interface LiveRound { id: string; stage: WrbStage; number: number; startsAt: number | null; ongoing: boolean; finished: boolean }

/** "14", "sf", "final-1": in the address of the page. */
export const roundKey = (r: Pick<LiveRound, 'stage' | 'number'>) => (r.stage === 'swiss' ? String(r.number) : `${r.stage === 'semi' ? 'sf' : 'final'}${r.number === WHOLE_STAGE ? '' : `-${r.number}`}`);
export const roundShort = (r: Pick<LiveRound, 'stage' | 'number'>) => (r.stage === 'swiss' ? String(r.number) : r.number === WHOLE_STAGE ? (r.stage === 'semi' ? 'SF' : 'Final') : `${r.stage === 'semi' ? 'SF' : 'Final'} ${r.number > KNOCKOUT_GAMES ? 'SD' : r.number}`);

export function parseLiveRounds(tours: unknown[]): LiveRound[] {
  return tours.flatMap(t => (t as { rounds?: { id: string; name: string; startsAt?: number; ongoing?: boolean; finished?: boolean }[] }).rounds ?? []).flatMap(r => {
    const at = parseRoundName(r.name);
    return at ? [{ id: r.id, ...at, startsAt: r.startsAt ?? null, ongoing: Boolean(r.ongoing), finished: Boolean(r.finished) }] : [];
  });
}

/** The round being played, else one due to start within minutes, else the last one played, else the next. */
export function currentRound(rounds: LiveRound[], now: number): LiveRound | null {
  const due = (r: LiveRound) => !r.finished && r.startsAt !== null && r.startsAt - now < 2 * 60_000 && now - r.startsAt < 3 * 3_600_000;
  // The latest: Lichess can call the semifinals live while the final is played.
  return rounds.filter(r => r.ongoing).at(-1) ?? rounds.find(due) ?? rounds.filter(r => r.finished).at(-1) ?? rounds[0] ?? null;
}

export interface LiveSide { name: string; fideId: number | null; fed: string | null; rating: number | null; /** Seconds. */ clock: number | null }
export interface LiveBoard { id: string; board: number; /** Which game between these two, for a round that holds a whole match. */ game: number; white: LiveSide; black: LiveSide; /** "1-0", "½-½"; null while it is played. */ result: string | null }

interface SideJson { name?: string; fideId?: number; fed?: string; rating?: number; clock?: number }
const side = (p: SideJson | undefined, fallback: string): LiveSide => ({
  name: p?.name ?? fallback, fideId: p?.fideId ?? null, fed: p?.fed ?? null, rating: p?.rating ?? null, clock: p?.clock === undefined ? null : Math.floor(p.clock / 100),
});

export function parseBoards([round]: unknown[]): LiveBoard[] {
  const games = (round as { games?: { id: string; players?: SideJson[]; status?: string }[] }).games ?? [];
  const met = new Map<string, number>();
  const gameNo = (g: { players?: SideJson[] }) => {
    const pair = [0, 1].map(i => String(g.players?.[i]?.fideId ?? g.players?.[i]?.name)).sort().join(':');
    met.set(pair, (met.get(pair) ?? 0) + 1);
    return met.get(pair) as number;
  };
  return games.map((g, i) => ({
    id: g.id, board: i + 1, game: gameNo(g), white: side(g.players?.[0], 'White'), black: side(g.players?.[1], 'Black'),
    result: g.status && g.status !== '*' ? g.status : null,
  }));
}
