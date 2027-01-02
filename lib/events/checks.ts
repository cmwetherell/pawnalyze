/** What has to be true of an event at any time. The health route shows what is not; the recurring check acts on it. Pure. */
import { monthOf } from '@/lib/ratings/fide';
import { whitePoints } from '@/lib/wrb/standings';
import { handmade } from './photos';
import { counted, hasBegun, lateOpen, placesOpen } from './lineup';
import { latestForecast, progressOf } from './progress';
import { dueNow, windowsOf } from './schedule';
import type { EventForecast, EventOdds, EventRecord } from './types';

/** After the last round nothing is left to chance; null while a playoff is open. */
export function finishedOdds(record: EventRecord): EventOdds[] | null {
  const { table, winner } = progressOf(record);
  if (winner === null) return null;
  const top = record.config.spots?.n ?? 3;
  return table.map(s => ({ fideId: s.fideId, pTitle: s.fideId === winner ? 1 : 0, pTop: s.rank <= top ? 1 : 0, points: s.points }));
}

export interface Problem { level: 'error' | 'todo'; text: string }

/** Without a new list the site goes on with last month's ratings and nothing looks broken, so it has to be said. */
export function ratingProblems(listMonth: string | null, records: EventRecord[], now: number): Problem[] {
  const month = monthOf(now);
  const waiting = records.filter(r => r.state === 'published' && !r.config.tourId && Date.parse(r.config.startsAt) > now);
  if (listMonth === month || waiting.length === 0) return [];
  const soon = waiting.some(r => Date.parse(r.config.startsAt) - now < 7 * DAY);
  if (new Date(now).getUTCDate() < 3 && !waiting.some(r => Date.parse(r.config.startsAt) - now < 2 * DAY)) return [];
  return [{ level: soon ? 'error' : 'todo', text: `the ratings are from FIDE's list of ${listMonth ?? 'an unknown month'}, not ${month}. See the workflow "FIDE ratings"` }];
}

const STALE_MS = 25 * 60_000;
const DAY = 86_400_000;

export function problemsOf(record: EventRecord, forecasts: EventForecast[], now: number): Problem[] {
  const { config, players, rounds, games } = record;
  const out: Problem[] = [];
  const error = (text: string) => out.push({ level: 'error', text });
  const todo = (text: string) => out.push({ level: 'todo', text });
  const starts = Date.parse(config.startsAt);
  if (record.state === 'needs-work') { if (Date.parse(config.endsAt) > now) todo(`no page: ${record.reason}`); return out; }
  if (record.state === 'watching') {
    if (starts - now < 14 * DAY && now < Date.parse(config.endsAt)) todo(`no page: ${record.reason}. If the field is announced, add it to ANNOUNCED (lib/events/series.ts)`);
    return out;
  }

  const { done, over, tied, table } = progressOf(record);
  if (record.error) error(`last pass failed: ${record.error}`);
  if (!config.tourId && starts - now < 2 * DAY && now < Date.parse(config.endsAt)) error('it is about to start and has no Lichess broadcast');
  const windows = windowsOf(config.slug, config.clock, rounds);
  // Asked for a moment well inside the round, so a late start is not taken for a fault.
  if ([0, 1].some(k => dueNow(windows, now - STALE_MS - k * 180_000).length > 0) && windows.some(w => w.from <= now && now <= w.to) && (!record.syncedAt || now - Date.parse(record.syncedAt) > STALE_MS)) error(`a round is on, last read ${record.syncedAt ?? 'never'}`);
  if (config.tourId && !over && now > Date.parse(config.endsAt) + DAY) error(`it should be over, but only ${done} of ${config.rounds} rounds are complete`);
  if (tied.length > 0) todo(`level for first: ${tied.join(', ')}. Name the winner in OVERRIDES (lib/events/series.ts)`);

  const latest = latestForecast(forecasts);
  const open = placesOpen(record);
  const late = lateOpen(record);
  if (open > 0) todo(late ? `${open} of ${config.size} players left and nobody has the place yet; the odds use a stand-in. Look for the replacement, or confirm it in WITHDRAWN (lib/events/series.ts)` : `${open} of ${config.size} places are open. Add whoever is announced to ANNOUNCED (lib/events/series.ts)`);
  if (open > 0 && !late) { /* No odds until the field is complete. */ }
  else if (!latest) error('no forecast');
  else {
    const sum = latest.odds.reduce((a, o) => a + o.pTitle, 0);
    if (Math.abs(sum - 1) > 0.005) error(`title chances add up to ${sum.toFixed(3)}`);
    if (latest.seq < done && !(over && tied.length > 0)) error(`the forecast is from round ${latest.seq}, ${done} are complete`);
  }

  if (config.listed) error(`Lichess lists ${config.listed} players, more than there are places; the field from before stays. Say who left in WITHDRAWN (lib/events/series.ts)`);
  const c = counted(record);
  for (const l of config.lineup ?? []) if (l.after > 0 && !l.sure && !over) todo(`${l.out.name} (${l.out.fideId}) has not played since round ${l.after} and counts as withdrawn. Confirm it with the organizer in WITHDRAWN (lib/events/series.ts), or set after: null if they are still playing`);
  if (!over && done > 1 && config.kind !== 'match') {
    const sat = new Set(games.filter(g => g.number === done && g.result !== null && !g.unplayed).flatMap(g => [g.whiteId, g.blackId]));
    const missing = [...players].sort((a, b) => b.rating - a.rating).slice(0, 20).filter(p => !sat.has(p.fideId) && !c.gone.has(p.fideId));
    if (missing.length > 0 && missing.length <= 3) todo(`no game in round ${done}: ${missing.map(p => `${p.name} (${p.fideId})`).join(', ')}. A bye, or a withdrawal?`);
  }

  const ids = new Set([...players.map(p => p.fideId), ...(config.lineup ?? []).map(l => l.out.fideId)]);
  const strangers = new Set(games.flatMap(g => [g.whiteId, g.blackId]).filter((id): id is number => id !== null && !ids.has(id)));
  if (strangers.size > 0) error(`players in games but not in the field: ${[...strangers].join(', ')}`);
  const seen = new Set<string>();
  for (const g of games) for (const id of [g.whiteId, g.blackId]) {
    const k = `${g.number}:${id}`;
    if (seen.has(k)) error(`${id} has two games in round ${g.number}`);
    seen.add(k);
  }
  // Points from the games against Lichess's own table: byes and forfeits are the honest differences.
  const points = new Map<number, number>();
  for (const g of games) if (g.result && g.number <= done) {
    const w = whitePoints(g.result);
    points.set(g.whiteId as number, (points.get(g.whiteId as number) ?? 0) + w);
    points.set(g.blackId as number, (points.get(g.blackId as number) ?? 0) + 1 - w);
  }
  // Lichess does not follow the rules on withdrawals from a round-robin.
  const off = (config.kind !== 'swiss' && c.gone.size > 0 ? [] : players).filter(p => p.official && Math.abs(p.official.points - (points.get(p.fideId) ?? 0)) > (config.kind === 'swiss' ? 1 : 0));
  if (off.length > 0) error(`points differ from Lichess: ${off.map(p => `${p.name} ${points.get(p.fideId) ?? 0} here, ${p.official?.points} there`).join('; ')}`);

  // Those near the top come back at the next event, so their cut-outs are made during this one.
  const near = players.length <= 20 ? players.length : 6;
  const faces = [...new Set([...(latest?.odds ?? table).slice(0, near), ...(done > 0 ? table.slice(0, near) : [])].map(o => o.fideId))];
  const bare = faces.filter(id => !handmade(id));
  if (bare.length > 0 && now < Date.parse(config.endsAt) + 7 * DAY) todo(`no cut-out photo for ${bare.map(id => `${players.find(p => p.fideId === id)?.name} (${id}${record.photos[id] ? ', Commons photo shown' : ', no photo'})`).join(', ')}`);
  return out;
}
