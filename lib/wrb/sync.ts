/**
 * One pass of the World Rapid and Blitz sync, run by the cron route: rounds, players and results from Lichess and
 * chess-results into the wrb_2026_* tables, then a blitz forecast for every state that has none yet.
 */
import { BLITZ_EVENTS, RAPID_EVENTS, SYNC_ENDS_AT, WRB_EVENTS } from './config';
import { modelFor } from './model';
import { KO_SEQ, champion, finishedKnockoutGames, lastCompleteRound } from './progress';
import { forecast } from './simulate';
import { fetchPlayers, fetchRoundGames, fetchRounds } from './sources';
import { knockoutMatches } from './standings';
import { ensureTables, readGames, readOddsSeqs, readPlayers, readRounds, writeGames, writeOdds, writePlayers, writeRounds } from './store';
import type { WrbEvent, WrbGame } from './types';

export const N_SIMS = 10_000;
/** Lichess limits how fast one address may ask. */
const PAUSE_MS = 1_200;
/** No new work after this long, so a pass ends before the next one starts. */
const BUDGET_MS = 120_000;

const pause = () => new Promise(resolve => setTimeout(resolve, PAUSE_MS));
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export interface EventReport { event: WrbEvent; state: 'over' | 'synced' | 'failed'; changed: boolean; games: number; forecasts: number[]; notes: string[] }

export async function syncAll(now = Date.now()): Promise<{ skipped?: string; events: EventReport[] }> {
  if (now >= Date.parse(SYNC_ENDS_AT)) return { skipped: 'the championships are over', events: [] };
  const stopAt = now + BUDGET_MS;
  await ensureTables();
  const events: EventReport[] = [];
  // Blitz first: that is what is being played.
  for (const event of [...BLITZ_EVENTS, ...RAPID_EVENTS]) {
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
      if (/HTTP 429/.test(message(err))) break;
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

  const { players, unmatched, error } = await fetchPlayers(event);
  if (error) report.notes.push(error);
  if (unmatched.length) report.notes.push(`${unmatched.length} chess-results names without a Lichess player`);
  await writePlayers(event, players);
  report.changed = true;

  const stored = await readGames(event);
  const store = async (games: WrbGame[]) => { await writeGames(event, games); report.games += games.length; };
  for (const tour of cfg.tours) {
    await pause();
    const rounds = await fetchRounds(tour);
    await writeRounds(event, rounds);
    // Only rounds that have begun and lack a result. Lichess streams a round of many boards slowly, so catching up takes
    // a few passes; every round is stored as it comes.
    const missing = rounds.filter(r => {
      if (r.status === 'scheduled' && (r.startsAt === null || Date.parse(r.startsAt) > Date.now())) return false;
      const own = stored.filter(g => g.roundId === r.roundId);
      return own.length === 0 || own.some(g => g.result === null);
    });
    for (const round of missing) {
      if (Date.now() > stopAt) { report.notes.push('more rounds in the next pass'); break; }
      await pause();
      await store(await fetchRoundGames(round));
    }
  }

  if (cfg.kind === 'blitz') report.forecasts = await forecastMissing(event, stopAt);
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
