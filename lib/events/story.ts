/** Which moments of an event are worth a post, and the facts for it. Pure. Used by scripts/social/draft.mts. */
import { formatPct } from '@/lib/format';
import { familyName, formatPoints, printName } from '@/lib/wrb/config';
import { favorites, progressOf, tableOf, unitOf } from './progress';
import { LIVE_SEQ, type EventForecast, type EventRecord } from './types';

/** A chance that moved this much since the last session of play is news. */
const BIG_MOVE = 0.12;
/** A new favorite is news only when clearly ahead, likely enough and on the way up: in an open field two players at 15% swap places every day. */
const CLEAR_LEAD = 0.03;
const LIKELY = 0.2;
const CLIMB = 0.05;
/** Rounds further apart than this belong to two sessions: a day of rapid or blitz makes one post, not nine. */
const BREAK = 10 * 3_600_000;
const SITE = 'https://www.pawnalyze.com/simulations/';
export const POST_LIMIT = 280;
const LINK_COUNTS = 23;

export type StoryKind = 'preview' | 'winner' | 'playoff' | 'favorite' | 'move' | 'last-round';
export interface Chance { fideId: number; name: string; short: string; now: number; before: number; points: number; rank: number }
export interface Story {
  slug: string;
  /** With its article. */
  event: string;
  /** Rounds over, and how many of them are new since the last session. */
  through: number; fresh: number;
  /** Why it is worth a post, the strongest first; empty when it is not. */
  kinds: StoryKind[];
  chances: Chance[];
  /** Results since the last session of everyone whose chance is worth a mention. */
  results: string[];
  headline: string;
  /** A first version, within the limit of X. */
  text: string;
  url: string;
}

/** The last round of each session, in order. */
export function sessionsOf({ rounds }: Pick<EventRecord, 'rounds'>): number[] {
  const sorted = [...rounds].sort((a, b) => a.number - b.number);
  return sorted.filter((r, i) => {
    const next = sorted[i + 1];
    // A round without a start follows on from the one before it.
    return !next || (next.startsAt !== null && Date.parse(next.startsAt) - Date.parse([...sorted.slice(0, i + 1)].reverse().find(q => q.startsAt)?.startsAt ?? next.startsAt) > BREAK);
  }).map(r => r.number);
}

/** X counts every link as 23 characters. */
export const postLength = (text: string) => text.replace(/https?:\/\/\S+/g, 'x'.repeat(LINK_COUNTS)).length;
const pct = (v: number) => formatPct(v, 0);
const list = (names: string[]) => (names.length < 2 ? names.join() : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** The event as it stood after round `through`; null without a forecast for that moment. */
export function storyAt(record: EventRecord, forecasts: EventForecast[], through: number): Story | null {
  const { config, players } = record;
  const then: EventRecord = { ...record, games: record.games.map(g => (g.number > through ? { ...g, result: null } : g)) };
  const progress = progressOf(through === config.rounds ? record : { ...then, rounds: record.rounds.map(r => (r.number > through ? { ...r, status: 'scheduled' as const } : r)), config: { ...config, winner: progressOf(record).done === through ? config.winner : null } });
  if (progress.done !== through) return null;
  const at = (seq: number) => forecasts.find(f => f.seq === seq && seq !== LIVE_SEQ);
  const from = sessionsOf(record).filter(n => n < through).at(-1) ?? 0;
  const [now, before] = [at(through), at(from)];
  if (!now || !before) return null;

  const table = new Map(tableOf(then, through).map(s => [s.fideId, s]));
  const was = new Map(before.odds.map(o => [o.fideId, o.pTitle]));
  const chances = favorites(now).flatMap((o): Chance[] => {
    const p = players.find(q => q.fideId === o.fideId);
    return p ? [{ fideId: p.fideId, name: printName(p.name, p.fed), short: familyName(p.name), now: o.pTitle, before: was.get(p.fideId) ?? 0, points: table.get(p.fideId)?.points ?? 0, rank: table.get(p.fideId)?.rank ?? 0 }] : [];
  });
  if (chances.length < 2) return null;
  const [first, second] = chances;
  const unit = unitOf(config.kind);
  const winner = chances.find(c => c.fideId === progress.winner) ?? null;
  const swing = [...chances].sort((a, b) => Math.abs(b.now - b.before) - Math.abs(a.now - a.before))[0];
  const old = favorites(before)[0]?.fideId;

  const kinds: StoryKind[] = [];
  if (through === 0) kinds.push('preview');
  else if (winner) kinds.push('winner');
  else if (progress.over) kinds.push('playoff');
  else {
    if (first.fideId !== old && first.now >= LIKELY && first.now - second.now >= CLEAR_LEAD && first.now - first.before >= CLIMB) kinds.push('favorite');
    if (Math.abs(swing.now - swing.before) >= BIG_MOVE) kinds.push('move');
    // Nothing is at stake in a last round that one player has all but won.
    if (through === config.rounds - 1 && first.now < 0.95) kinds.push('last-round');
  }

  const told = new Set([first.fideId, second.fideId, swing.fideId, ...(winner ? [winner.fideId] : [])]);
  const short = (id: number | null) => familyName(players.find(p => p.fideId === id)?.name ?? '');
  const results = through === 0 ? [] : then.games
    .filter(g => g.result && g.number > from && (told.has(g.whiteId ?? 0) || told.has(g.blackId ?? 0)))
    .map(g => `${unit} ${g.number}: ${short(g.whiteId)} – ${short(g.blackId)} ${g.result?.replace('-', '–').replaceAll('1/2', '½')}`);

  // "the Grand Swiss 2025", but "Tata Steel Masters 2027".
  const event = `${/^(World|Women|Grand|Candidates|FIDE)/.test(config.name) ? 'the ' : ''}${config.name}`;
  const url = `${SITE}${config.slug}`;
  const after = `After ${unit} ${through} of ${config.rounds}`;
  const tied = progress.tied.map(id => chances.find(c => c.fideId === id)?.short ?? short(id));
  const start = at(0)?.odds.find(o => o.fideId === winner?.fideId)?.pTitle;
  const score = (c: Chance) => formatPoints(c.points) || '0';
  const final = (c: Chance) => (config.kind === 'match' ? `, ${score(c)}–${score(c === first ? second : first)}` : ` with ${score(c)} points from ${through} rounds`);
  const moved = (c: Chance) => `${c.now > c.before ? 'up' : 'down'} from ${pct(c.before)}`;
  const top = (n: number) => chances.filter(c => c.now >= 0.01).slice(0, n).map(c => `${c.short} ${pct(c.now)}`).join('\n');
  const [headline, lead] = winner ? [`${winner.name} wins ${event}`, `${winner.name} wins ${event}${final(winner)}.${start === undefined ? '' : ` Our simulations gave ${winner.short} ${pct(start)} before ${unit} 1.`}`]
    : progress.over ? [`${list(tied)} finish level`, `${list(tied)} finish ${event} level on points. A playoff decides.`]
      : through === 0 ? [`${first.name} is the favorite`, `Who wins ${event}? ${first.name} is our favorite at ${pct(first.now)}.`]
        : kinds[0] === 'favorite' ? [`${first.name} is the new favorite`, `${first.name} is the new favorite to win ${event}: ${pct(first.now)}, ${moved(first)}.`]
          : kinds[0] === 'move' ? [`${swing.name} is ${swing.now > swing.before ? 'up' : 'down'} to ${pct(swing.now)}`, `${swing.name}’s chance to win ${event} is ${moved(swing)} to ${pct(swing.now)}.`]
            : kinds[0] === 'last-round' ? [`One ${unit} left: ${first.name} at ${pct(first.now)}`, `One ${unit} left in ${event}. ${first.name} is at ${pct(first.now)}, ${second.name} at ${pct(second.now)}.`]
              : [`${first.name} leads the odds at ${pct(first.now)}`, `${first.name} is at ${pct(first.now)} to win ${event}.`];

  const write = (n: number) => [lead, ...(progress.over ? [] : [`${through === 0 ? 'Chance to win' : after}:\n${top(n)}`]), url].join('\n\n');
  let n = 5;
  while (n > 2 && postLength(write(n)) > POST_LIMIT) n--;
  return { slug: config.slug, event, through, fresh: through - from, kinds, chances, results, headline, text: write(n), url };
}
