/**
 * Records a finished Lichess broadcast for the replay test: npx tsx scripts/events/record.mts <broadcast id> <name>
 * or, from files already fetched: npx tsx scripts/events/record.mts <tour.json> <players.json> <all.pgn> <name>
 */
import { readFileSync, writeFileSync } from 'node:fs';

import { parseEventGames, parseTour } from '@/lib/events/source';

const LICHESS = 'https://lichess.org';
const args = process.argv.slice(2);
const name = args.at(-1) as string;
const read = async (path: string) => { const r = await fetch(`${LICHESS}${path}`); if (!r.ok) throw new Error(`HTTP ${r.status} from ${path}`); return r.text(); };
const [tour, players, pgn] = args.length === 4 ? args.slice(0, 3).map(f => readFileSync(f, 'utf8'))
  : [await read(`/api/broadcast/${args[0]}`), await read(`/broadcast/${args[0]}/players`), await read(`/api/broadcast/${args[0]}.pgn?clocks=false&comments=false`)];

const json = JSON.parse(tour);
const { rounds } = parseTour(json);
const { id, name: title, tier, info, dates } = json.tour;
const out = {
  tour: { id, name: title, tier, info, dates },
  rounds: rounds.map(r => [r.roundId, r.number, r.startsAt]),
  players: (JSON.parse(players) as Record<string, unknown>[]).map(p => [p.fideId, p.name, p.title ?? null, p.fed ?? null, p.rating ?? null, p.score ?? null, p.rank ?? null]),
  games: parseEventGames(pgn, rounds).map(g => [g.gameId, g.number, g.board, g.whiteId, g.blackId, g.result]),
};
writeFileSync(`tests/events/fixtures/${name}.json`, JSON.stringify(out));
console.log(`${name}: ${out.players.length} players, ${out.rounds.length} rounds, ${out.games.length} games`);
