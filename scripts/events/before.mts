/**
 * The chance each player had before round 1 of a finished Swiss or round-robin, from the ratings Lichess recorded for it.
 * For events the site did not follow; the number goes in `before` in lib/tournaments.ts.
 *
 *   npx tsx scripts/events/before.mts <broadcast id> <rounds> <classical|rapid|blitz> [open|women]
 */
import { eventModel } from '@/lib/events/model';
import { lichessSource } from '@/lib/events/source';
import { forecastEvent } from '@/lib/events/simulate';
import type { EventClock } from '@/lib/events/types';

const [id, rounds, clock, section = 'open'] = process.argv.slice(2);
if (!id || !rounds || !clock) throw new Error('usage: before.mts <broadcast id> <rounds> <clock> [section]');
const field = await lichessSource.field(id);
const { tour } = await lichessSource.tour(id);
const kind = /swiss/i.test(tour.info?.format ?? '') ? 'swiss' : 'round-robin';
const sims = 20_000;
const odds = forecastEvent({
  config: { kind, cycles: 1, rounds: Number(rounds), spots: null, playoff: false }, players: field, games: [], done: 0, sims,
  model: eventModel({ clock: clock as EventClock, section: section as 'open' | 'women' }),
});
const byId = new Map(field.map(p => [p.fideId, p]));
const first = field.find(p => p.rank === 1);
const list = [...odds].sort((a, b) => b.pTitle - a.pTitle);
const line = (o: (typeof odds)[number]) => `${(o.pTitle * 100).toFixed(2).padStart(6)}%  ${byId.get(o.fideId)?.name} (${byId.get(o.fideId)?.rating})`;
console.log(`${tour.name}: ${field.length} players, ${sims} simulations before round 1\n${list.slice(0, 10).map(line).join('\n')}`);
const won = odds.find(o => o.fideId === first?.fideId);
console.log(`First at the end: ${won ? `${line(won)}, ${list.indexOf(won) + 1}. of the favorites` : `${first?.name}, not in the simulated field`}`);
