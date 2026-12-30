/** The wrb_2026_* tables on Neon: their definitions, and everything the sync writes. Pages read through ./queries. */
import { createKysely } from '@vercel/postgres-kysely';
import { sql } from 'kysely';

import type { OddsPoint, RoundStatus, WrbEvent, WrbGame, WrbOdds, WrbPlayer, WrbResult, WrbRound, WrbStage } from './types';

interface PlayersTable {
  event: string; fide_id: number; name: string; title: string | null; fed: string; rating: number; performance: number | null;
  official_rank: number | null; official_points: number | null; official_round: number | null; buchholz_cut1: number | null; buchholz: number | null;
  updated_at: Date;
}
interface RoundsTable {
  round_id: string; event: string; stage: string; number: number; name: string; starts_at: Date | null; status: string; updated_at: Date;
}
interface GamesTable {
  game_id: string; event: string; round_id: string; stage: string; number: number; board: number;
  white_id: number | null; black_id: number | null; white_name: string; black_name: string; result: string | null; updated_at: Date;
}
interface OddsTable {
  event: string; seq: number; fide_id: number; p_top4: number; p_final: number; p_title: number; n_sims: number; created_at: Date;
}
export interface WrbDatabase {
  wrb_2026_players: PlayersTable;
  wrb_2026_rounds: RoundsTable;
  wrb_2026_games: GamesTable;
  wrb_2026_odds: OddsTable;
}

const db = () => createKysely<WrbDatabase>();

/** Adds the tables where they do not exist yet; never changes or drops one. */
export async function ensureTables(): Promise<void> {
  const d = db();
  await sql`CREATE TABLE IF NOT EXISTS wrb_2026_players (
    event text NOT NULL, fide_id integer NOT NULL, name text NOT NULL, title text, fed text NOT NULL, rating integer NOT NULL,
    performance integer, official_rank integer, official_points real, official_round integer, buchholz_cut1 real, buchholz real,
    updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (event, fide_id))`.execute(d);
  await sql`CREATE TABLE IF NOT EXISTS wrb_2026_rounds (
    round_id text PRIMARY KEY, event text NOT NULL, stage text NOT NULL, number integer NOT NULL, name text NOT NULL,
    starts_at timestamptz, status text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())`.execute(d);
  await sql`CREATE TABLE IF NOT EXISTS wrb_2026_games (
    game_id text PRIMARY KEY, event text NOT NULL, round_id text NOT NULL, stage text NOT NULL, number integer NOT NULL, board integer NOT NULL,
    white_id integer, black_id integer, white_name text NOT NULL, black_name text NOT NULL, result text,
    updated_at timestamptz NOT NULL DEFAULT now())`.execute(d);
  await sql`CREATE INDEX IF NOT EXISTS wrb_2026_games_event ON wrb_2026_games (event, stage, number)`.execute(d);
  await sql`CREATE TABLE IF NOT EXISTS wrb_2026_odds (
    event text NOT NULL, seq integer NOT NULL, fide_id integer NOT NULL, p_top4 real NOT NULL, p_final real NOT NULL, p_title real NOT NULL,
    n_sims integer NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (event, seq, fide_id))`.execute(d);
}

const n = (v: number | string | null): number | null => (v === null ? null : Number(v));

export async function readPlayers(event: WrbEvent): Promise<WrbPlayer[]> {
  const rows = await db().selectFrom('wrb_2026_players').selectAll().where('event', '=', event).orderBy('fide_id').execute();
  return rows.map(r => ({
    fideId: r.fide_id, name: r.name, title: r.title, fed: r.fed, rating: r.rating, performance: r.performance,
    official: r.official_rank === null || r.official_round === null ? null : {
      rank: r.official_rank, points: n(r.official_points) ?? 0, afterRound: r.official_round, buchholzCut1: n(r.buchholz_cut1) ?? 0, buchholz: n(r.buchholz) ?? 0,
    },
  }));
}

export async function readRounds(event: WrbEvent): Promise<WrbRound[]> {
  const rows = await db().selectFrom('wrb_2026_rounds').selectAll().where('event', '=', event).orderBy('stage', 'desc').orderBy('number').orderBy('round_id').execute();
  return rows.map(r => ({
    roundId: r.round_id, stage: r.stage as WrbStage, number: r.number, name: r.name,
    startsAt: r.starts_at ? new Date(r.starts_at).toISOString() : null, status: r.status as RoundStatus,
  }));
}

export async function readGames(event: WrbEvent): Promise<WrbGame[]> {
  const rows = await db().selectFrom('wrb_2026_games').selectAll().where('event', '=', event).orderBy('number').orderBy('round_id').orderBy('board').execute();
  return rows.map(r => ({
    gameId: r.game_id, roundId: r.round_id, stage: r.stage as WrbStage, number: r.number, board: r.board,
    whiteId: r.white_id, blackId: r.black_id, whiteName: r.white_name, blackName: r.black_name, result: r.result as WrbResult | null,
  }));
}

export async function readOdds(event: WrbEvent): Promise<OddsPoint[]> {
  const rows = await db().selectFrom('wrb_2026_odds').selectAll().where('event', '=', event).orderBy('seq').orderBy('p_title', 'desc').execute();
  return rows.map(r => ({ seq: r.seq, fideId: r.fide_id, pTop4: Number(r.p_top4), pFinal: Number(r.p_final), pTitle: Number(r.p_title) }));
}

/** The states with a forecast that is still good: no result of a round it knew has come in or changed since. */
export async function readOddsSeqs(event: WrbEvent): Promise<Set<number>> {
  const { rows } = await sql<{ seq: number }>`
    SELECT o.seq FROM (SELECT seq, min(created_at) AS made FROM wrb_2026_odds WHERE event = ${event} GROUP BY seq) o
    WHERE NOT EXISTS (
      SELECT 1 FROM wrb_2026_games g
      WHERE g.event = ${event} AND g.stage = 'swiss' AND g.number <= o.seq AND g.result IS NOT NULL AND g.updated_at > o.made)`.execute(db());
  return new Set(rows.map(r => r.seq));
}

// ------------------------------------------------------------------ writes (the sync only)

const CHUNK = 200;
async function inChunks<T>(rows: T[], write: (chunk: T[]) => Promise<unknown>): Promise<void> {
  for (let i = 0; i < rows.length; i += CHUNK) await write(rows.slice(i, i + CHUNK));
}

export async function writePlayers(event: WrbEvent, players: WrbPlayer[]): Promise<void> {
  const at = new Date();
  await inChunks(players, chunk => db().insertInto('wrb_2026_players')
    .values(chunk.map(p => ({
      event, fide_id: p.fideId, name: p.name, title: p.title, fed: p.fed, rating: p.rating, performance: p.performance,
      official_rank: p.official?.rank ?? null, official_points: p.official?.points ?? null, official_round: p.official?.afterRound ?? null,
      buchholz_cut1: p.official?.buchholzCut1 ?? null, buchholz: p.official?.buchholz ?? null, updated_at: at,
    })))
    .onConflict(oc => oc.columns(['event', 'fide_id']).doUpdateSet(eb => ({
      name: eb.ref('excluded.name'), title: eb.ref('excluded.title'), fed: eb.ref('excluded.fed'), rating: eb.ref('excluded.rating'),
      performance: eb.ref('excluded.performance'),
      // A read without chess-results keeps the last official values.
      official_rank: sql<number | null>`coalesce(excluded.official_rank, wrb_2026_players.official_rank)`,
      official_points: sql<number | null>`coalesce(excluded.official_points, wrb_2026_players.official_points)`,
      official_round: sql<number | null>`coalesce(excluded.official_round, wrb_2026_players.official_round)`,
      buchholz_cut1: sql<number | null>`coalesce(excluded.buchholz_cut1, wrb_2026_players.buchholz_cut1)`,
      buchholz: sql<number | null>`coalesce(excluded.buchholz, wrb_2026_players.buchholz)`,
      updated_at: eb.ref('excluded.updated_at'),
    })))
    .execute());
}

export async function writeRounds(event: WrbEvent, rounds: WrbRound[]): Promise<void> {
  const at = new Date();
  if (rounds.length === 0) return;
  await db().insertInto('wrb_2026_rounds')
    .values(rounds.map(r => ({
      round_id: r.roundId, event, stage: r.stage, number: r.number, name: r.name, starts_at: r.startsAt ? new Date(r.startsAt) : null,
      status: r.status, updated_at: at,
    })))
    .onConflict(oc => oc.column('round_id').doUpdateSet(eb => ({
      stage: eb.ref('excluded.stage'), number: eb.ref('excluded.number'), name: eb.ref('excluded.name'),
      starts_at: eb.ref('excluded.starts_at'), status: eb.ref('excluded.status'), updated_at: eb.ref('excluded.updated_at'),
    })))
    .execute();
}

export async function writeGames(event: WrbEvent, games: WrbGame[]): Promise<void> {
  const at = new Date();
  await inChunks(games, chunk => db().insertInto('wrb_2026_games')
    .values(chunk.map(g => ({
      game_id: g.gameId, event, round_id: g.roundId, stage: g.stage, number: g.number, board: g.board,
      white_id: g.whiteId, black_id: g.blackId, white_name: g.whiteName, black_name: g.blackName, result: g.result, updated_at: at,
    })))
    .onConflict(oc => oc.column('game_id').doUpdateSet(eb => ({
      number: eb.ref('excluded.number'), board: eb.ref('excluded.board'), white_id: eb.ref('excluded.white_id'), black_id: eb.ref('excluded.black_id'),
      white_name: eb.ref('excluded.white_name'), black_name: eb.ref('excluded.black_name'), result: eb.ref('excluded.result'),
      // When the result last changed: older forecasts are made again.
      updated_at: sql<Date>`CASE WHEN wrb_2026_games.result IS DISTINCT FROM excluded.result THEN excluded.updated_at ELSE wrb_2026_games.updated_at END`,
    })))
    .execute());
}

/** Lichess can take a game out of a round and put it back under another ID: the old one goes. */
export async function dropOtherGames(event: WrbEvent, roundId: string, keep: WrbGame[]): Promise<void> {
  if (keep.length === 0) return;
  await db().deleteFrom('wrb_2026_games').where('event', '=', event).where('round_id', '=', roundId).where('game_id', 'not in', keep.map(g => g.gameId)).execute();
}

export async function writeOdds(event: WrbEvent, seq: number, odds: WrbOdds[], sims: number): Promise<void> {
  await db().deleteFrom('wrb_2026_odds').where('event', '=', event).where('seq', '=', seq).execute();
  await inChunks(odds, chunk => db().insertInto('wrb_2026_odds')
    .values(chunk.map(o => ({ event, seq, fide_id: o.fideId, p_top4: o.pTop4, p_final: o.pFinal, p_title: o.pTitle, n_sims: sims, created_at: new Date() })))
    .onConflict(oc => oc.columns(['event', 'seq', 'fide_id']).doNothing())
    .execute());
}
