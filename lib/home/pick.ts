/** What the home page shows at a given moment, so nobody has to change it when an event starts or ends. Pure. */

export interface HomeEvent {
  id: string;
  section: 'open' | 'women';
  startsAt: string;
  /** The planned end; the real one once it is over. */
  endsAt: string;
  live: boolean;
  over: boolean;
  /** Over, and the winner is known: a tie can wait for a playoff. */
  won: boolean;
  /** Can stand on top; the others are in the results only. */
  top: boolean;
  /** Has the odds after every round. */
  charted: boolean;
}

export interface HomePick { top: string | null; results: string[]; story: string | null }

const DAY = 86_400_000;
/** How long a winner stays on top while no other event is played. */
export const WINNER_STAYS = 2 * DAY;
export const N_RESULTS = 5;

const start = (e: HomeEvent) => Date.parse(e.startsAt);
const end = (e: HomeEvent) => Date.parse(e.endsAt);
const women = (e: HomeEvent) => (e.section === 'women' ? 1 : 0);
/** The newest result first; an open event before a women's one that ended the same day. */
const newest = (a: HomeEvent, b: HomeEvent) => Math.floor(end(b) / DAY) - Math.floor(end(a) / DAY) || women(a) - women(b) || end(b) - end(a);
const soonest = (a: HomeEvent, b: HomeEvent) => start(a) - start(b) || women(a) - women(b);

/** The event being played; else the last winner for two days; else the next event, however far away; else the last winner still. */
function pickTop(events: HomeEvent[], now: number): HomeEvent | null {
  // An event that never got its last result must not stay for good.
  const playing = events.filter(e => !e.over && (e.live || (start(e) <= now && now < end(e) + WINNER_STAYS)));
  const over = events.filter(e => e.over).sort(newest);
  const next = events.filter(e => !e.over && start(e) > now).sort(soonest);
  const fresh = over.filter(e => now < end(e) + WINNER_STAYS);
  return playing.sort((a, b) => Number(b.live) - Number(a.live) || soonest(a, b))[0] ?? fresh[0] ?? next[0] ?? over[0] ?? null;
}

export function pickHome(events: HomeEvent[], now: number): HomePick {
  const top = pickTop(events.filter(e => e.top), now);
  const won = events.filter(e => e.won).sort(newest);
  return {
    top: top?.id ?? null,
    // The one on top is not told twice.
    results: won.filter(e => e.id !== top?.id).slice(0, N_RESULTS).map(e => e.id),
    story: won.find(e => e.charted)?.id ?? null,
  };
}
