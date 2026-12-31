/**
 * Who left an event and who came in, and what that does to the table. Before round 1 a player is replaced or leaves a
 * place open; later on the games of one who stopped count by FIDE's Competition Rules, 6.6 and 6.7. Pure.
 */
import { gamePoints } from '@/lib/wrb/standings';
import { printName } from '@/lib/wrb/config';
import type { WrbGame, WrbPlayer } from '@/lib/wrb/types';
import { WITHDRAWN } from './series';
import type { EventRecord, LineupChange } from './types';

/** So many places can open up late without the odds going down: a stand-in takes each of them. */
export const LATE_PLACES = 2;
/** Away for this many finished rounds in a row: a player counts as gone. */
const AWAY = 2;

type Field = Pick<EventRecord, 'config' | 'players' | 'games'>;
type Played = Pick<EventRecord, 'config' | 'players' | 'rounds' | 'games'>;

/** With a result, and with moves: a forfeit is no game. */
const isReal = (g: WrbGame) => g.result !== null && !g.unplayed;
const has = (g: WrbGame, id: number) => g.whiteId === id || g.blackId === id;
export const hasBegun = (games: WrbGame[]) => games.some(g => g.result !== null);

/** Places of a round-robin that nobody has yet. */
export const placesOpen = ({ config, players, games }: Field): number => (hasBegun(games) ? 0 : Math.max(0, (config.size ?? 0) - players.length));
const vacated = ({ lineup }: EventRecord['config']) => (lineup ?? []).filter(c => c.after === 0 && c.in === null).length;
/** Open because somebody left a full field, not because it was never complete. */
export const lateOpen = (e: Field): boolean => { const open = placesOpen(e); return open > 0 && open <= LATE_PLACES && vacated(e.config) >= open; };

/** Negative IDs, so that nobody takes them for players. */
export const standIns = (e: Field): WrbPlayer[] => {
  const rating = Math.round(e.players.reduce((a, p) => a + p.rating, 0) / e.players.length);
  return Array.from({ length: placesOpen(e) }, (_, i) => ({ fideId: -1 - i, name: 'To be announced', title: null, fed: 'FID', rating, performance: null, official: null }));
};

export interface Counted {
  /** Everyone whose results count. */
  players: WrbPlayer[];
  /** The games that count, with the points given to those who had nobody to play. */
  games: WrbGame[];
  /** The games as they are shown: none that will never be played. */
  shown: WrbGame[];
  /** Those who play no more. */
  gone: Set<number>;
  /** Those among them whose results do not count. */
  void: Set<number>;
}

/** What counts after withdrawals. `seq` leaves out those that were not known yet after that round. */
export function counted({ config, players, rounds, games }: Played, seq = Infinity): Counted {
  const left = config.kind === 'match' ? [] : (config.lineup ?? []).filter(c => c.seen <= seq);
  const after = new Map(left.map(c => [c.out.fideId, c.after]));
  if (after.size === 0) return { players, games, shown: games, gone: new Set(), void: new Set() };
  const shown = games.filter(g => g.result !== null || [g.whiteId, g.blackId].every(id => g.number <= (after.get(id as number) ?? Infinity)));
  const gone = new Set(players.map(p => p.fideId).filter(id => after.has(id)));
  if (config.kind === 'swiss' || gone.size === 0) return { players, games: shown, shown, gone, void: new Set() };

  // Less than half of the games played: none of them counts. Otherwise all do, and the opponents left get a point each.
  const due = (players.length - 1) * config.cycles;
  const none = new Set([...gone].filter(id => games.filter(g => isReal(g) && has(g, id) && g.number <= (after.get(id) as number)).length * 2 < due));
  const given: WrbGame[] = [];
  for (const id of gone) if (!none.has(id)) for (const p of players) {
    if (gone.has(p.fideId)) continue;
    const met = shown.filter(g => has(g, id) && has(g, p.fideId)).length;
    const free = Array.from({ length: config.rounds }, (_, i) => i + 1).filter(r => r > (after.get(id) as number) && ![...shown, ...given].some(g => g.number === r && has(g, p.fideId)));
    for (const number of free.slice(0, config.cycles - met)) {
      given.push({ gameId: '', roundId: rounds.find(r => r.number === number)?.roundId ?? '', stage: 'swiss', number, board: 0, whiteId: p.fideId, blackId: id, whiteName: p.name, blackName: '', result: '1-0', unplayed: true });
    }
  }
  return { players: players.filter(p => !none.has(p.fideId)), games: [...shown, ...given].filter(g => ![...none].some(id => has(g, id))), shown, gone, void: none };
}

/** The points of those whose results do not count, for the foot of the table. */
export const voidPoints = ({ shown }: Counted, through: number) => gamePoints(shown, through);

/** Rounds that are over on Lichess, from the first on. */
function roundsOver({ rounds, games }: Played): number {
  for (let r = 1; ; r++) {
    const parts = rounds.filter(x => x.number === r);
    if (parts.length === 0 || !parts.every(p => p.status === 'finished') || !games.some(g => g.number === r && g.result !== null)) return r - 1;
  }
}

/** The changes made by hand and those that Lichess shows, oldest first. */
export function lineupOf(record: EventRecord, old: EventRecord | null, now: number): LineupChange[] | undefined {
  const { config, players, games } = record;
  const ids = new Set(players.map(p => p.fideId));
  const by = new Map([...(old?.players ?? []), ...players].map(p => [p.fideId, p]));
  const at = new Date(now).toISOString();
  const person = (p: WrbPlayer) => ({ fideId: p.fideId, name: p.name, title: p.title, fed: p.fed, rating: p.rating });
  const hand = WITHDRAWN[config.slug] ?? [];
  let list = [...(config.lineup ?? [])];

  if (!hasBegun(games)) {
    // The field of a Swiss changes by the day until it starts.
    if (config.kind === 'swiss' || old?.state !== 'published') return config.lineup;
    // Someone who is back never left, and whoever came for them was never there.
    const undone = new Set(list.filter(c => ids.has(c.out.fideId)).map(c => c.in?.fideId));
    list = list.filter(c => !ids.has(c.out.fideId));
    const was = new Set(old.players.map(p => p.fideId));
    const out = old.players.filter(p => !ids.has(p.fideId) && !undone.has(p.fideId) && !list.some(c => c.out.fideId === p.fideId));
    const came = players.filter(p => !was.has(p.fideId));
    // A new name in a field that was never full takes nobody's place.
    const full = placesOpen(old) <= vacated(old.config);
    list.push(...out.map((p): LineupChange => ({ at, out: person(p), in: null, after: 0, seen: 0, sure: hand.some(h => h.fideId === p.fideId) })));
    if (full) list = list.map(c => { const p = c.in === null ? came.shift() : undefined; return p ? { ...c, at, in: person(p) } : c; });
  } else if (config.kind !== 'match') {
    const over = roundsOver(record);
    const last = new Map<number, number>();
    for (const g of games) if (isReal(g)) for (const id of [g.whiteId, g.blackId]) if (id !== null) last.set(id, Math.max(last.get(id) ?? 0, g.number));
    const lastOf = (id: number) => last.get(id) ?? 0;
    // A guess is taken back when the player sits down again, or by hand.
    list = list.filter(c => c.after === 0 || c.sure || (lastOf(c.out.fideId) <= c.after && !hand.some(h => h.fideId === c.out.fideId && h.after === null)));
    const away = players.filter(p => lastOf(p.fideId) > 0 && over - lastOf(p.fideId) >= AWAY && !list.some(c => c.after > 0 && c.out.fideId === p.fideId) && !hand.some(h => h.fideId === p.fideId));
    // Many at once are boards that were not broadcast.
    if (away.length <= Math.max(2, players.length / 20)) list.push(...away.map((p): LineupChange => ({ at, out: person(p), in: null, after: lastOf(p.fideId), seen: over, sure: false })));
    for (const h of hand) {
      const p = by.get(h.fideId);
      if (!p || !h.after) continue;
      const known = list.find(c => c.after > 0 && c.out.fideId === h.fideId);
      list = [...list.filter(c => c !== known), { at: known?.at ?? at, out: person(p), in: null, after: h.after, seen: known?.seen ?? Math.max(over, h.after), sure: true }];
    }
  }
  return list.length > 0 || config.lineup ? list : undefined;
}

/** Lichess's field put right by hand, and never larger than the event. `listed` is set when it is and nothing tells who plays. */
export function fieldFrom(record: EventRecord, list: WrbPlayer[], old: EventRecord | null | undefined): { players: WrbPlayer[]; size?: number; listed?: number } {
  const { config, games } = record;
  const begun = hasBegun(games);
  const before = old?.state === 'published' ? old.players : null;
  let players = list;
  if (!begun) {
    const hand = (WITHDRAWN[config.slug] ?? []).filter(h => h.after === 0);
    players = players.filter(p => !hand.some(h => h.fideId === p.fideId));
    for (const { in: p } of hand) if (p && !players.some(x => x.fideId === p.fideId)) players = [...players, { ...p, title: null, performance: null, official: null }];
  } else if (before) {
    // Nobody who has played disappears, even when Lichess takes them off the list.
    players = [...players, ...before.filter(p => !list.some(x => x.fideId === p.fideId) && games.some(g => g.result !== null && has(g, p.fideId)))];
  }
  if (config.kind === 'match') return { players: before && players.length !== 2 ? before : players };
  if (config.kind === 'swiss') return { players: before && players.length < before.length * 0.9 ? before : players };
  const size = config.size ?? (before ? before.length : undefined);
  const most = size ?? config.rounds / config.cycles + 1;
  if (players.length > most) {
    const paired = players.filter(p => games.some(g => has(g, p.fideId)));
    if (paired.length <= most && paired.length >= most - 1) return { players: paired, size: config.size };
    return { players: before ?? players, size: config.size, listed: players.length };
  }
  if (!before || begun || players.length >= before.length) return { players, size: config.size };
  // One or two may have left; a list that is suddenly short is a list being edited.
  return before.length - players.length <= LATE_PLACES ? { players, size } : { players: before, size: config.size };
}

/** Left before round 1, and not in the field any more. */
export const formerPlayer = ({ config, players }: Pick<EventRecord, 'config' | 'players'>, id: number): LineupChange | undefined =>
  (players.some(p => p.fideId === id) ? undefined : config.lineup?.find(c => c.out.fideId === id));

const list = (names: string[]) => (names.length < 2 ? names.join() : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
const nameOf = (p: { name: string; fed: string }) => printName(p.name, p.fed);

/** Changes seen together are told together: nobody says who came for whom. */
export function lineupNotes(record: Played): { at: string; text: string; outs: number[]; ins: { fideId: number; name: string }[] }[] {
  const { config, players } = record;
  const { void: none } = counted(record);
  const groups = new Map<string, LineupChange[]>();
  // In a big open only those who could have mattered.
  const known = new Set([...players].sort((a, b) => b.rating - a.rating).slice(0, 20).map(p => p.fideId));
  for (const c of config.lineup ?? []) if (config.kind !== 'swiss' || known.has(c.out.fideId)) {
    const key = c.after > 0 ? `${c.out.fideId}` : `${c.at}:${c.in !== null}`;
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  return [...groups.values()].map(g => {
    const outs = list(g.map(c => nameOf(c.out)));
    const ins = g.flatMap(c => (c.in ? [{ fideId: c.in.fideId, name: nameOf(c.in) }] : []));
    const [c] = g;
    const text = ins.length > 0 ? `${list(ins.map(p => p.name))} ${ins.length > 1 ? 'replace' : 'replaces'} ${outs}.`
      : c.after === 0 ? `${outs} ${c.sure ? `${g.length > 1 ? 'have' : 'has'} withdrawn` : `${g.length > 1 ? 'are' : 'is'} no longer in the lineup`}.`
        : `${outs} ${c.sure ? `withdrew after round ${c.after}` : `has not played since round ${c.after}`}.${config.kind === 'swiss' ? '' : none.has(c.out.fideId) ? ' With fewer than half of the games played, the results do not count.' : ' The opponents left get a point each.'}`;
    return { at: c.at, text, outs: g.map(x => x.out.fideId), ins };
  }).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
