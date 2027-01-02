/** A recorded broadcast served as Lichess would have at any moment: rounds open and close, results come in one by one. */
import { readFileSync } from 'node:fs';

import type { Tour } from '@/lib/events/eligibility';
import type { EventSource, FieldEntry } from '@/lib/events/source';
import type { FideRating, PublishedList } from '@/lib/ratings/fide';
import { standings } from '@/lib/wrb/standings';
import type { WrbGame, WrbResult, WrbRound } from '@/lib/wrb/types';

type PlayerRow = [number, string, string | null, string | null, number | null, number | null, number | null];
interface Fixture { tour: Tour; rounds: [string, number, string][]; players: PlayerRow[]; games: [string, number, number, number, number, WrbResult | null][] }

const HOUR = 3_600_000;
export const LASTS = 5 * HOUR;

export class Replay implements EventSource {
  readonly fixture: Fixture;
  now = 0;
  asked = 0;
  constructor(name: string) { this.fixture = JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8')) as Fixture; }

  start(round: number): number { return Date.parse(this.fixture.rounds.find(r => r[1] === round)?.[2] as string); }

  /** Games end one after another between the second and the fifth hour. */
  private endsAt(round: number, board: number): number {
    const boards = this.fixture.games.filter(g => g[1] === round).length;
    return this.start(round) + 2 * HOUR + (board / boards) * 3 * HOUR;
  }

  private visible(pairingsAhead: boolean): WrbGame[] {
    const rounds = new Map(this.fixture.rounds.map(r => [r[1], r[0]]));
    return this.fixture.games
      .filter(g => pairingsAhead || this.start(g[1]) - 12 * HOUR <= this.now)
      .map(([gameId, number, board, whiteId, blackId, result]) => ({
        gameId, roundId: rounds.get(number) as string, stage: 'swiss' as const, number, board, whiteId, blackId, whiteName: '', blackName: '',
        result: this.endsAt(number, board) <= this.now ? result : null,
      }));
  }
  private get robin() { return /robin/i.test(this.fixture.tour.info?.format ?? ''); }

  async tours() { this.asked++; return [this.fixture.tour]; }
  async tour() {
    this.asked++;
    const rounds: WrbRound[] = this.fixture.rounds.map(([roundId, number, startsAt]) => ({
      roundId, stage: 'swiss', number, name: `Round ${number}`, startsAt,
      status: this.now >= Date.parse(startsAt) + LASTS ? 'finished' : this.now >= Date.parse(startsAt) ? 'live' : 'scheduled',
    }));
    return { tour: this.fixture.tour, rounds, others: [] };
  }
  async list(month: string): Promise<PublishedList | null> { void month; return null; }
  async rating(fideId?: number): Promise<FideRating> { void fideId; this.asked++; return { title: 'GM', classical: 2700, rapid: 2650, blitz: null }; }
  async games(_id: string, _rounds: WrbRound[], only?: WrbRound) { this.asked++; return this.visible(this.robin).filter(g => !only || g.roundId === only.roundId); }
  async field(): Promise<FieldEntry[]> {
    this.asked++;
    const score = new Map<number, { points: number; played: number }>();
    const add = (id: number | null, v: number) => { const s = score.get(id as number) ?? { points: 0, played: 0 }; score.set(id as number, { points: s.points + v, played: s.played + 1 }); };
    for (const g of this.visible(this.robin)) if (g.result) { const w = g.result === '1-0' ? 1 : g.result === '0-1' ? 0 : 0.5; add(g.whiteId, w); add(g.blackId, 1 - w); }
    const rows = this.fixture.players.map(([fideId, name, title, fed, rating]) => ({
      fideId, name, title, fed: fed ?? 'FID', rating: rating ?? 0, performance: null, official: null, score: score.get(fideId)?.points ?? 0, played: score.get(fideId)?.played ?? 0, rank: 0 as number | null,
    }));
    // As on Lichess: level on points, the Buchholz decides.
    const rank = new Map(standings(rows, this.visible(this.robin), 99).map(s => [s.fideId, s.rank]));
    for (const r of rows) r.rank = rank.get(r.fideId) ?? null;
    return rows;
  }
}
