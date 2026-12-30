/**
 * One pass of the World Rapid and Blitz sync, run by the cron route: rounds, players and results from Lichess and
 * chess-results into the wrb_2026_* tables, then a blitz forecast for every state that has none yet.
 */
import { BLITZ_EVENTS, RAPID_EVENTS, SYNC_ENDS_AT, WHOLE_STAGE, WRB_EVENTS } from './config';
import { modelFor } from './model';
import { KO_SEQ, champion, finishedKnockoutGames, lastCompleteRound } from './progress';
import { forecast } from './simulate';
import { fetchPlayers, fetchRoundGames, fetchRounds } from './sources';
import { knockoutMatches, stageDecided } from './standings';
import { dropOtherGames, ensureTables, readGames, readOddsSeqs, readPlayers, readRounds, writeGames, writeOdds, writePlayers, writeRounds } from './store';
import type { WrbEvent, WrbGame, WrbRound } from './types';

export const N_SIMS = 2_500;
/** Lichess limits how fast one address may ask. */
const PAUSE_MS = 2_000;
/** What it asks for after a 429. */
const QUIET_MS = 62_000;
/** No new work after this long, so a pass ends before the next one starts. */
const BUDGET_MS = 120_000;

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const pause = () => wait(PAUSE_MS);
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const isLimited = (err: unknown) => /HTTP 429/.test(message(err));

/** Runs a request again after a minute of quiet when Lichess says there were too many, if the pass has time for it. */
async function patient<T>(request: () => Promise<T>, stopAt: number): Promise<T> {
  try {
    return await request();
  } catch (err) {
    if (!isLimited(err) || Date.now() + QUIET_MS > stopAt) throw err;
    await wait(QUIET_MS);
    return request();
  }
}

export interface EventReport { event: WrbEvent; state: 'over' | 'synced' | 'failed'; changed: boolean; games: number; forecasts: number[]; notes: string[] }

export async function syncAll(now = Date.now()): Promise<{ skipped?: string; events: EventReport[] }> {
  if (now >= Date.parse(SYNC_ENDS_AT)) return { skipped: 'the championships are over', events: [] };
  const stopAt = now + BUDGET_MS;
  await ensureTables();
  const events: EventReport[] = [];
  // Blitz first: that is what is being played. The two sections take turns, so a limit never keeps the same one waiting.
  const turn = Math.floor(now / 180_000) % 2 === 0;
  for (const event of [...(turn ? BLITZ_EVENTS : [...BLITZ_EVENTS].reverse()), ...RAPID_EVENTS]) {
    const report: EventReport = { event, state: 'synced', changed: false, games: 0, forecasts: [], notes: [] };
    events.push(report);
    try {
      await syncEvent(event, report, stopAt);
    } catch (err) {
      report.state = 'failed';
      report.notes.push(message(err));
      // What is stored may still lack a forecast.
      if (WRB_EVENTS[event].kind === 'blitz' && report.forecasts.length === 0) report.forecasts = await forecastMissing(event, stopAt).catch(() => []);
      console.warn(`[wrb] ${event}: ${message(err)}`);
      // Lichess asks for a full minute of quiet after this.
      if (isLimited(err)) break;
    }
  }
  return { events };
}

async function isOver(event: WrbEvent): Promise<boolean> {
  const cfg = WRB_EVENTS[event];
  const [players, rounds, games] = await Promise.all([readPlayers(event), readRounds(event), readGames(event)]);
  const official = players.some(p => p.official?.afterRound === cfg.rounds);
  if (!official || lastCompleteRound(rounds, games) < cfg.rounds) return false;
  if (cfg.kind === 'rapid') return true;
  return champion(games) !== null && (await readOddsSeqs(event)).has(KO_SEQ + finishedKnockoutGames(games));
}

async function syncEvent(event: WrbEvent, report: EventReport, stopAt: number): Promise<void> {
  const cfg = WRB_EVENTS[event];
  if (await isOver(event)) { report.state = 'over'; return; }

  const stored = await readGames(event);
  // Once the Swiss is over and its final table is in, only the knockout is read: every request counts against Lichess's limit.
  const [known, knownRounds] = await Promise.all([readPlayers(event), readRounds(event)]);
  const swissDone = lastCompleteRound(knownRounds, stored) === cfg.rounds && known.some(p => p.official?.afterRound === cfg.rounds);
  if (!swissDone) {
    const { players, unmatched, error } = await patient(() => fetchPlayers(event), stopAt);
    if (error) report.notes.push(error);
    if (unmatched.length) report.notes.push(`${unmatched.length} chess-results names without a Lichess player`);
    await writePlayers(event, players);
  }
  report.changed = true;

  const store = async (games: WrbGame[]) => { await writeGames(event, games); report.games += games.length; };
  // Every broadcast of the event first: a round is complete only when all of its boards are in.
  const broadcasts: WrbRound[][] = [];
  for (const tour of cfg.tours.filter(t => !swissDone || t.stage === 'knockout')) {
    await pause();
    const rounds = (await patient(() => fetchRounds(tour), stopAt)).map(r => stageStatus(r, stored));
    await writeRounds(event, rounds);
    broadcasts.push(rounds);
  }
  for (const rounds of broadcasts) {
    // Only rounds that have begun and lack a result. Lichess streams a round of many boards slowly, so catching up takes
    // a few passes; every round is stored as it comes.
    const missing = rounds.filter(r => {
      // Its next games are added as they are paired, so it is read until the stage is decided.
      if (r.number === WHOLE_STAGE && r.stage !== 'swiss' && stageDecided(stored, r.stage)) return false;
      if (r.status === 'scheduled' && (r.startsAt === null || Date.parse(r.startsAt) > Date.now())) return false;
      const own = stored.filter(g => g.roundId === r.roundId);
      return r.number === WHOLE_STAGE || own.length === 0 || own.some(g => g.result === null);
    });
    for (const round of missing) {
      if (Date.now() > stopAt) { report.notes.push('more rounds in the next pass'); break; }
      await pause();
      const games = await patient(() => fetchRoundGames(round), stopAt);
      await store(games);
      if (round.number === WHOLE_STAGE) {
        await dropOtherGames(event, round.roundId, games);
        await writeRounds(event, [stageStatus(round, games)]);
      }
    }
  }

  if (cfg.kind === 'blitz') report.forecasts = await forecastMissing(event, stopAt);
}

/** Between two games Lichess calls a round that holds a whole stage finished. It is live from its first game until every match has a winner. */
function stageStatus(round: WrbRound, games: WrbGame[]): WrbRound {
  if (round.number !== WHOLE_STAGE || round.stage === 'swiss' || !games.some(g => g.stage === round.stage)) return round;
  return { ...round, status: stageDecided(games, round.stage) ? 'finished' : 'live' };
}

/** A forecast after every completed round (the past ones too, so the chart has a history) and after every knockout game. */
async function forecastMissing(event: WrbEvent, stopAt: number): Promise<number[]> {
  const { rounds: total } = WRB_EVENTS[event];
  const [players, rounds, games, have] = await Promise.all([readPlayers(event), readRounds(event), readGames(event), readOddsSeqs(event)]);
  const done = lastCompleteRound(rounds, games);
  const seqs: number[] = [];
  for (let r = 0; r <= done; r++) seqs.push(r);
  if (done === total) {
    // The four are certain once chess-results has the final table or their games are on the boards.
    const known = players.some(p => p.official?.afterRound === total) || knockoutMatches(games).filter(m => m.stage === 'semi').length === 2;
    if (!known) seqs.pop();
    const ko = finishedKnockoutGames(games);
    if (known && ko > 0) seqs.push(KO_SEQ + ko);
  }
  const made: number[] = [];
  // Newest first: the current odds matter most.
  for (const seq of seqs.filter(s => !have.has(s)).reverse()) {
    if (Date.now() > stopAt) break;
    const through = Math.min(seq, total);
    // The state after the Swiss leaves the knockout games out.
    const seen = seq > KO_SEQ ? games : games.filter(g => g.stage === 'swiss' || g.result === null);
    await writeOdds(event, seq, forecast({ players, games: seen, through, rounds: total, sims: N_SIMS, model: modelFor(WRB_EVENTS[event].section) }), N_SIMS);
    made.push(seq);
  }
  return made;
}
