/**
 * One pass over the elite events, run by the cron route. `discover` looks for new events and refreshes the ones coming up;
 * `syncEvents` follows the rounds being played. Both write to the store they are given, so a past event can be replayed.
 */
import { finishedOdds } from './checks';
import { classify, isCandidate, isElite, isMatch, type Tour } from './eligibility';
import { eventModel } from './model';
import { handmade } from './photos';
import { counted, fieldFrom, lateOpen, lineupOf, placesOpen, standIns } from './lineup';
import { progressOf } from './progress';
import { fideRatings, ratedAs, type FideRatings } from './ratings';
import { ANNOUNCED, OVERRIDES, type Announced } from './series';
import { SIMS, forecastEvent } from './simulate';
import { DISCOVER_EVERY } from './schedule';
import type { EventSource, FieldEntry } from './source';
import type { EventStore } from './store';
import { LIVE_SEQ, type EventConfig, type EventPhoto, type EventRecord } from './types';
import type { WrbGame, WrbPlayer } from '@/lib/wrb/types';

/** Results of a changed model are not mixed with old ones. */
const MODEL_VERSION = 1;
const DAY = 86_400_000;
/** How far ahead a broadcast is looked at: Lichess has the field a few days before the start at best. */
const AHEAD = 21 * DAY;
/** An event is looked at for this long after its end, for late corrections; then its page stays as it is. */
export const SETTLES = 3 * DAY;
/** Broadcasts whose field is known and not elite, so that nobody asks for them twice a day. */
const PASSED_OVER = 'passed-over';
/** In the last two days before an event its field is compared more often: players are replaced late. */
const LAST_DAYS = 2 * DAY;
const LATE_LOOK = 3 * 3_600_000;

export interface SyncDeps {
  source: EventSource;
  store: EventStore;
  photos: (players: { fideId: number; name: string }[]) => Promise<Record<string, EventPhoto>>;
  now: number;
  /** Lichess limits how fast one address may ask. */
  pause: () => Promise<void>;
  /** No new work after this moment. */
  stopAt: number;
}

export interface EventReport { slug: string; state: string; changed: boolean; forecasts: number[]; notes: string[]; /** The field is unknown until then. */ lookAgain?: number }

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
export const isLimited = (err: unknown) => /HTTP 429/.test(message(err));

const blank = (config: EventConfig): EventRecord => ({ config, state: 'watching', reason: null, players: [], rounds: [], games: [], photos: {}, syncedAt: null, error: null });
const withOverrides = (c: EventConfig): EventConfig => ({ ...c, ...OVERRIDES[c.slug] });
/** The announced field, with the ratings of the newest FIDE list. */
const fieldOf = (a: Announced, ratings: FideRatings): WrbPlayer[] => a.field.map(f => ({ ...f, title: null, performance: null, official: null, ...ratedAs(ratings, f.fideId, a.config.clock) }));

// ------------------------------------------------------------------ discovery

/** Twice a day, and sooner when an event starts whose field is not known: a duel is over soon. */
export const nextLook = (reports: EventReport[], now: number): number => Math.min(now + DISCOVER_EVERY, ...reports.flatMap(r => (r.lookAgain && r.lookAgain > now ? [r.lookAgain] : [])));

export async function discover(deps: SyncDeps): Promise<EventReport[]> {
  const { source, store, now, pause } = deps;
  const reports: EventReport[] = [];
  const run = async (slug: string, work: (report: EventReport) => Promise<void>) => {
    const report: EventReport = { slug, state: '', changed: false, forecasts: [], notes: [] };
    reports.push(report);
    try {
      await work(report);
    } catch (err) {
      if (isLimited(err)) throw err;
      report.notes.push(message(err));
    }
  };

  // Announced fields need no broadcast, so their pages do not depend on Lichess.
  const { ratings, left, note } = await fideRatings(ANNOUNCED.filter(a => Date.parse(a.config.startsAt) > now).flatMap(a => a.field.map(f => f.fideId)), deps);
  if (left > 0) reports.push({ slug: 'ratings', state: '', changed: false, forecasts: [], notes: [note ?? `${left} left for the next pass`], lookAgain: now + (note ? 360 : 10) * 60_000 });
  for (const a of ANNOUNCED) await run(a.config.slug, report => announce(a, ratings, report, deps));

  const known = await store.list();
  const listed = await source.tours();
  const tours = new Map<string, Tour>(listed.filter(t => isCandidate(t) && (t.dates?.[0] ?? 0) < now + AHEAD && (t.dates?.at(-1) ?? 0) > now - 2 * DAY).map(t => [t.id, t]));
  // Everything that still has something to say, listed or not.
  for (const e of known) if (e.config.tourId && !tours.has(e.config.tourId) && Date.parse(e.config.endsAt) > now - SETTLES) tours.set(e.config.tourId, { id: e.config.tourId, name: '' });
  const passed = new Set((await store.meta(PASSED_OVER))?.split(' ').filter(id => tours.has(id)));
  for (const [id, listedAs] of tours) {
    if (passed.has(id)) continue;
    if (Date.now() > deps.stopAt) { reports.push({ slug: id, state: '', changed: false, forecasts: [], notes: ['left for the next pass'] }); continue; }
    await run(id, async report => { if (await adopt(listedAs, known, ratings, report, deps) === 'no') passed.add(id); });
    await pause();
  }
  await store.putMeta(PASSED_OVER, [...passed].join(' '));
  return reports;
}

/** The page of an announced event, until its broadcast takes over. */
async function announce(a: Announced, ratings: FideRatings, report: EventReport, deps: SyncDeps): Promise<void> {
  const old = await deps.store.get(a.config.slug);
  report.state = old?.state ?? 'published';
  if (old?.config.tourId || deps.now > Date.parse(a.config.endsAt)) return;
  // Once it has begun the ratings are those it began with.
  const players = old && deps.now > Date.parse(a.config.startsAt) ? old.players : fieldOf(a, ratings);
  const record: EventRecord = { ...(old ?? blank({ ...a.config, tourId: null, winner: null })), config: withOverrides({ ...a.config, tourId: null, winner: null, lineup: old?.config.lineup }), state: 'published', players };
  Object.assign(record, { players: fieldFrom(record, players, null).players });
  await finish(record, old, report, deps);
}

/** Reads one broadcast and decides what becomes of it. "no": its field is known, and it is not for this site. */
async function adopt(listed: Tour, known: EventRecord[], ratings: FideRatings, report: EventReport, deps: SyncDeps): Promise<'no' | void> {
  const { source, pause, now } = deps;
  const { id } = listed;
  const old = known.find(e => e.config.tourId === id) ?? known.find(e => ANNOUNCED.some(a => a.config.slug === e.config.slug && a.tour.test(listed.name)));
  // The field comes first: for most broadcasts it is the only thing asked for.
  const field = await source.field(id);
  const match = isMatch(listed, field.length);
  const fieldKnown = field.length >= (match ? 2 : 4);
  if (!old && !isElite(listed.name, field.map(f => f.rating), match)) {
    report.slug = listed.name;
    report.state = fieldKnown ? 'not elite' : 'field not known yet';
    // The pairings go up when play starts: that is the moment to look again.
    if (!fieldKnown && listed.dates?.[0]) report.lookAgain = listed.dates[0] + 45 * 60_000;
    return fieldKnown ? 'no' : undefined;
  }
  await pause();
  const read = await source.tour(id);
  const { config, state, reason } = classify(read.tour, { rounds: read.rounds.length, players: field.length });
  if (old) Object.assign(config, { slug: old.config.slug, name: old.config.name, winner: old.config.winner, size: old.config.size, lineup: old.config.lineup, taken: old.config.taken });
  report.slug = config.slug;
  // An announced event says what the broadcast leaves out.
  const announced = ANNOUNCED.find(a => a.config.slug === config.slug);
  const said = announced?.config;
  if (said) Object.assign(config, { size: said.size, playoff: said.playoff, spots: said.spots, location: said.location, website: said.website });
  const record: EventRecord = { ...(old ?? blank(config)), config: withOverrides(config), state, reason, rounds: read.rounds };

  // Until Lichess has the whole field, the announced one stays, and so does its page.
  const whole = !announced || old?.config.taken || field.length >= (said?.size ?? announced.field.length) || (now > Date.parse(config.startsAt) && field.length >= announced.field.length);
  if (!whole) {
    record.players = fieldOf(announced, ratings);
    record.players = fieldFrom(record, record.players, null).players;
  }
  else if (field.length >= 2) {
    // The pairings of a round-robin tell who plays when the list has too many.
    if (state === 'published' && config.kind !== 'swiss') {
      await pause();
      record.games = keepOrder(await source.games(id, read.rounds));
    }
    takeField(record, merge(field, state === 'published'), old);
    if (announced) record.config.taken = true;
  }
  if (whole && record.state === 'published' && (config.kind === 'match' ? record.players.length !== 2 : record.players.length < 4)) {
    record.state = 'watching';
    record.reason = 'the field is not known yet';
    report.lookAgain = Date.parse(config.startsAt) + 45 * 60_000;
  }
  // The field of a round-robin says how many rounds there are; a mismatch means someone is missing.
  if (whole && record.state === 'published' && config.kind === 'round-robin') {
    const n = record.players.length;
    if ((n % 2 ? n : n - 1) * config.cycles !== config.rounds && old?.state !== 'published') { record.state = 'watching'; record.reason = `${n} players known for ${config.rounds} rounds`; }
  }
  if (record.state === 'published') {
    if (config.kind === 'swiss') { await pause(); record.games = await catchUp(record, record.games, deps, now); }
    applyOfficial(record, field, old);
  }
  await finish(record, old ?? null, report, deps, read.others);
}

// ------------------------------------------------------------------ a round being played

export async function syncEvents(slugs: string[], deps: SyncDeps): Promise<EventReport[]> {
  const reports: EventReport[] = [];
  for (const slug of slugs) {
    const report: EventReport = { slug, state: '', changed: false, forecasts: [], notes: [] };
    reports.push(report);
    const old = await deps.store.get(slug);
    if (!old?.config.tourId || old.state !== 'published') { report.notes.push('not published'); continue; }
    if (Date.now() > deps.stopAt) { report.notes.push('left for the next pass'); continue; }
    try {
      const read = await deps.source.tour(old.config.tourId);
      const record: EventRecord = { ...old, rounds: read.rounds.length ? read.rounds : old.rounds };
      record.games = await catchUp(record, old.games, deps, deps.now);
      await deps.pause();
      const field = await deps.source.field(old.config.tourId);
      if (field.length >= 2 && (!old.config.size || old.config.taken || field.length >= old.config.size)) takeField(record, merge(field, true), old);
      applyOfficial(record, field, old);
      await finish(record, old, report, deps, read.others);
    } catch (err) {
      report.notes.push(message(err));
      await deps.store.put({ ...old, error: message(err) });
      if (isLimited(err)) break;
    }
  }
  return reports;
}

/** Reads the rounds that have begun and still lack a result, and replaces their games whole: Lichess can put a game back under another ID. */
async function catchUp(record: EventRecord, stored: WrbGame[], deps: SyncDeps, now: number): Promise<WrbGame[]> {
  let games = stored.filter(g => record.rounds.some(r => r.roundId === g.roundId));
  for (const round of record.rounds) {
    const begun = round.status !== 'scheduled' || (round.startsAt !== null && Date.parse(round.startsAt) - 20 * 60_000 <= now);
    // A game that will never be played is not waited for.
    const own = counted({ ...record, games: games.filter(g => g.roundId === round.roundId) }).shown;
    if (!begun || (own.length > 0 && own.every(g => g.result !== null))) continue;
    if (Date.now() > deps.stopAt) break;
    await deps.pause();
    const read = await deps.source.games(record.config.tourId as string, record.rounds, round);
    if (read.length > 0) games = [...games.filter(g => g.roundId !== round.roundId), ...read];
  }
  return keepOrder(games);
}

/** The players of the event from Lichess's list, and what the list says about its size. */
function takeField(record: EventRecord, list: WrbPlayer[], old: EventRecord | undefined): void {
  const { players, size, listed } = fieldFrom(record, list, old);
  record.players = players;
  record.config = { ...record.config, size, listed };
}

const keepOrder = (games: WrbGame[]) => [...games].sort((a, b) => a.number - b.number || a.board - b.board);

/** Lichess's field, without those who never played once the event is under way. */
function merge(field: FieldEntry[], published: boolean): WrbPlayer[] {
  const under = published && field.some(f => f.played > 2);
  return field.filter(f => !under || f.played > 0).map(({ fideId, name, title, fed, rating, performance }) => ({ fideId, name, title, fed, rating, performance, official: null }));
}

/** Lichess's own score and rank count between rounds, when they cover the same games as the table. They bring in byes. */
function applyOfficial(record: EventRecord, field: FieldEntry[], old?: EventRecord): void {
  const { done } = progressOf({ ...record, players: record.players.map(p => ({ ...p, official: null })) });
  const quiet = done > 0 && !record.games.some(g => g.number > done && g.result !== null);
  const by = new Map(field.map(f => [f.fideId, f]));
  const before = new Map(old?.players.map(p => [p.fideId, p.official]));
  record.players = record.players.map(p => {
    const f = by.get(p.fideId);
    // While a round is played the values from before it stay.
    const kept = before.get(p.fideId)?.afterRound === done ? before.get(p.fideId) ?? null : null;
    return { ...p, official: !quiet ? kept : f && f.score !== null && f.rank !== null ? { rank: f.rank, points: f.score, afterRound: done, buchholzCut1: 0, buchholz: 0 } : null };
  });
}

// ------------------------------------------------------------------ forecasts, photos, writing

async function finish(record: EventRecord, old: EventRecord | null, report: EventReport, deps: SyncDeps, others: string[] = []): Promise<void> {
  report.state = record.state;
  if (record.reason) report.notes.push(record.reason);
  const playoff = others.filter(o => /tie-?break|play-?off/i.test(o));
  if (playoff.length > 0) report.notes.push(`also on Lichess: ${playoff.join(', ')}`);
  if (record.state === 'published') {
    record.config = { ...record.config, lineup: lineupOf(record, old, deps.now) };
    const left = Date.parse(record.config.startsAt) - deps.now;
    if (left > 0 && left < LAST_DAYS + DISCOVER_EVERY) report.lookAgain = left <= LAST_DAYS ? deps.now + LATE_LOOK : deps.now + left - LAST_DAYS;
    report.forecasts = await forecastMissing(record, deps);
    await addPhotos(record, old, report, deps);
  }
  record.syncedAt = new Date(deps.now).toISOString();
  record.error = null;
  const face = (r: EventRecord | null) => r && sorted([r.config, r.state, r.players, r.rounds, r.games, r.photos]);
  report.changed = report.forecasts.length > 0 || face(record) !== face(old);
  await deps.store.put(record);
}

/** The database gives back the keys of an object in an order of its own. */
const sorted = (v: unknown) => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };

/** The state after round `seq`, or as it stands now: what the simulations start from. */
function stateAt(record: EventRecord, seq: number, done: number): WrbGame[] {
  if (seq === LIVE_SEQ) return record.games;
  // Pairings already known for the next round count for the newest state only; a round-robin has them all from the start.
  return record.games.filter(g => g.number <= seq || record.config.kind !== 'swiss' || (seq === done && g.number === seq + 1)).map(g => (g.number <= seq ? g : { ...g, result: null }));
}

/** A forecast after every round, the past ones too, and one that follows the round being played. Made again when a result, a rating or the field changes. */
async function forecastMissing(record: EventRecord, { store, stopAt }: SyncDeps): Promise<number[]> {
  const { config, games } = record;
  const late = lateOpen(record);
  if (placesOpen(record) > 0 && !late) {
    // Odds against nobody say nothing; those of a field that has lost a player are wrong.
    for (const f of await store.forecasts(config.slug)) await store.dropForecast(config.slug, f.seq);
    return [];
  }
  const { done, over } = progressOf(record);
  const have = new Map((await store.forecasts(config.slug)).map(f => [f.seq, f.basis]));
  const partial = !over && games.some(g => g.number > done && g.result !== null);
  if (!partial && have.has(LIVE_SEQ)) await store.dropForecast(config.slug, LIVE_SEQ);
  const seqs = [...(partial ? [LIVE_SEQ] : []), ...Array.from({ length: done + 1 }, (_, i) => done - i)];
  const model = eventModel(config);
  const made: number[] = [];
  for (const seq of seqs) {
    if (Date.now() > stopAt) break;
    const c = counted({ ...record, games: stateAt(record, seq, done) }, seq);
    const known = c.games;
    const players = late ? [...c.players, ...standIns(record)] : c.players;
    const field = players.map(p => `${p.fideId}:${p.rating}`).sort().join() + (c.gone.size > 0 ? `;${[...c.gone].sort().join()}` : '');
    const basis = hash(JSON.stringify([MODEL_VERSION, model, config.rounds, config.cycles, config.spots?.n, config.playoff, field, seq === done && over ? config.winner : 0, known.map(g => [g.whiteId, g.blackId, g.result, g.number])]));
    if (have.get(seq) === basis) continue;
    const sims = SIMS[config.kind];
    const through = Math.min(seq, done);
    // The end is a fact, not a forecast.
    const odds = seq === done && over ? finishedOdds(record) : forecastEvent({ config, players: players.map(p => (through === done && c.gone.size === 0 ? p : { ...p, official: null })), games: known, done: through, model, gone: c.gone, sims });
    if (odds === null) continue;
    await store.putForecast(config.slug, { seq, basis, sims, odds });
    made.push(seq);
  }
  return made;
}

/** In a small event everyone has a face; in a big one the strongest and those near the top. */
const SMALL_FIELD = 20;
const NEAR_TOP = 10;

/** Photos go into a shared set, so a player seen once has a face at the next event before anyone is asked. */
async function addPhotos(record: EventRecord, old: EventRecord | null, report: EventReport, deps: SyncDeps): Promise<void> {
  const { players } = record;
  let wanted = players;
  if (players.length > SMALL_FIELD) {
    const table = progressOf(record).table.slice(0, NEAR_TOP).map(s => s.fideId);
    const forecast = (await deps.store.forecasts(record.config.slug)).at(-1)?.odds.slice(0, NEAR_TOP).map(o => o.fideId) ?? [];
    const strongest = [...players].sort((a, b) => b.rating - a.rating).slice(0, NEAR_TOP).map(p => p.fideId);
    const near = new Set([...table, ...forecast, ...strongest]);
    wanted = players.filter(p => near.has(p.fideId));
  }
  const without = () => wanted.filter(p => !record.photos[p.fideId] && !handmade(p.fideId));
  if (without().length === 0) return;
  try {
    record.photos = { ...record.photos, ...await deps.store.photos(without().map(p => p.fideId)) };
    const missing = without();
    // Asked for once per look for new faces, not in every pass of a live round.
    if (missing.length === 0 || (old && missing.every(p => old.players.some(o => o.fideId === p.fideId)) && old.syncedAt && deps.now - Date.parse(old.syncedAt) < 3_600_000)) return;
    const found = await deps.photos(missing);
    record.photos = { ...record.photos, ...found };
    if (Object.keys(found).length > 0) await deps.store.putPhotos(record.photos);
  } catch (err) {
    report.notes.push(`photos: ${message(err)}`);
  }
}
