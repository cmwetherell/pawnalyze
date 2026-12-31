/** Where an event stands, worked out from what is stored. Pure. */
import { lastCompleteRound } from '@/lib/wrb/progress';
import { standings, type Standing } from '@/lib/wrb/standings';
import type { WrbGame } from '@/lib/wrb/types';
import { counted, voidPoints } from './lineup';
import { LIVE_SEQ, type EventForecast, type EventKind, type EventRecord } from './types';

export interface Progress {
  done: number;
  over: boolean;
  live: boolean;
  table: Standing[];
  /** Null while it is played, and after it when several are level on points and only a playoff tells. */
  winner: number | null;
  /** Level for first after the last round, with a playoff to decide. */
  tied: number[];
}

export function progressOf(record: Pick<EventRecord, 'config' | 'players' | 'rounds' | 'games'>): Progress {
  const { config, rounds } = record;
  const done = Math.min(config.rounds, lastCompleteRound(rounds, counted(record).shown));
  const rows = tableOf(record, done);
  // A match is decided once the rest cannot change it, or when it is broken off and the winner named by hand.
  const over = (done > 0 && (done >= config.rounds || (config.kind === 'match' && (rows[0]?.points ?? 0) > config.rounds / 2))) || (config.kind === 'match' && config.winner !== null);
  const { void: none } = counted(record);
  const level = rows.filter(s => s.points === rows[0]?.points && !none.has(s.fideId)).map(s => s.fideId);
  const winner = !over ? null : config.winner ?? (level.length === 1 || !config.playoff ? rows[0]?.fideId ?? null : null);
  const table = winner === null ? rows : [...rows.filter(s => s.fideId === winner), ...rows.filter(s => s.fideId !== winner)].map((s, i) => ({ ...s, rank: i + 1 }));
  return { done, over, live: rounds.some(r => r.status === 'live'), table, winner, tied: over && winner === null ? level : [] };
}

/** Points of the players each one has beaten, plus half of those drawn with. */
export function sonnebornBerger(games: WrbGame[], points: Map<number, number>, through: number): Map<number, number> {
  const out = new Map<number, number>();
  const add = (id: number, v: number) => out.set(id, (out.get(id) ?? 0) + v);
  for (const g of games) {
    if (!g.result || g.number > through || g.whiteId === null || g.blackId === null) continue;
    const w = g.result === '1-0' ? 1 : g.result === '0-1' ? 0 : 0.5;
    add(g.whiteId, w * (points.get(g.blackId) ?? 0));
    add(g.blackId, (1 - w) * (points.get(g.whiteId) ?? 0));
  }
  return out;
}

/** The table after round `through`. A round-robin (or a match) breaks ties by Sonneborn-Berger, a Swiss as lib/wrb does. */
export function tableOf(record: Pick<EventRecord, 'config' | 'players' | 'rounds' | 'games'>, through: number): Standing[] {
  const c = counted(record);
  const own = c.players.map(p => ({ ...p, official: null }));
  if (record.config.kind === 'swiss') {
    // Lichess gives the order; the Buchholz figures beside it are worked out here.
    const by = new Map(standings(own, c.games, through).map(r => [r.fideId, r]));
    return standings(c.players, c.games, through).map(r => ({ ...r, buchholz: by.get(r.fideId)?.buchholz ?? 0, buchholzCut1: by.get(r.fideId)?.buchholzCut1 ?? 0 }));
  }
  // Lichess's points may not follow the rules on withdrawals.
  const rows = standings(c.gone.size > 0 ? own : c.players, c.games, through);
  const sb = sonnebornBerger(c.games, new Map(rows.map(r => [r.fideId, r.points])), through);
  const points = voidPoints(c, through);
  const last = standings(record.players.filter(p => c.void.has(p.fideId)).map(p => ({ ...p, official: null })), c.shown, through).map(r => ({ ...r, points: points.get(r.fideId) ?? 0, buchholz: 0, buchholzCut1: 0 }));
  return [
    ...rows
      .map(r => ({ ...r, buchholz: sb.get(r.fideId) ?? 0, buchholzCut1: sb.get(r.fideId) ?? 0 }))
      .sort((a, b) => b.points - a.points || b.buchholz - a.buchholz || b.player.rating - a.player.rating),
    ...last,
  ].map((r, i) => ({ ...r, rank: i + 1 }));
}

export const latestForecast = (forecasts: EventForecast[]): EventForecast | null => forecasts.reduce<EventForecast | null>((a, f) => (a && a.seq > f.seq ? a : f), null);
export const historyOf = (forecasts: EventForecast[]): EventForecast[] => [...forecasts].sort((a, b) => a.seq - b.seq);

/** What a round is called: a match has one game in each. */
export const unitOf = (kind: EventKind) => (kind === 'match' ? 'game' : 'round');

export function forecastLabel(seq: number, done: number, kind: EventKind): string {
  const unit = unitOf(kind);
  if (seq === LIVE_SEQ) return `During ${unit} ${done + 1}`;
  return seq === 0 ? `Before ${unit} 1` : `After ${unit} ${seq}`;
}

/** The likeliest winners first, without the stand-ins of places that are still open. */
export const favorites = (f: EventForecast | null | undefined) => (f?.odds ?? []).filter(o => o.fideId > 0);

/** Where the list of simulations has an event. One that is over without a winner still has a playoff to come. */
export const groupOf = (e: { winner: boolean; live: boolean; done: number }): 'now' | 'upcoming' | 'past' => (e.winner ? 'past' : e.live || e.done > 0 ? 'now' : 'upcoming');
