/**
 * Writes lib/events/fide-list.json: this month's FIDE ratings of the announced players whose event has not begun.
 * Run it after the 1st of a month and after adding players to ANNOUNCED: npx tsx scripts/events/fide-list.mts
 */
import { writeFileSync } from 'node:fs';

import type { FideList } from '@/lib/events/ratings';
import { ANNOUNCED } from '@/lib/events/series';
import { parseFideProfile } from '@/lib/events/source';

const read = async (path: string): Promise<string> => {
  for (let n = 1; ; n++) {
    const r = await fetch(`https://ratings.fide.com/${path}`, { headers: { 'User-Agent': 'chess-event-sync/1.0' } });
    if (r.ok) return r.text();
    // Busy on the first day of a month.
    if (n === 5) throw new Error(`HTTP ${r.status} from ${path}`);
    await new Promise(resolve => setTimeout(resolve, n * 3000));
  }
};

const now = new Date();
const month = now.toISOString().slice(0, 7);
const ids = [...new Set(ANNOUNCED.filter(a => Date.parse(a.config.startsAt) > now.getTime()).flatMap(a => a.field.map(f => f.fideId)))].sort((a, b) => a - b);

// FIDE's page names the list it shows; before the new one is out, last month's would pass for it.
const label = now.toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
if (!(await read('download_lists.phtml')).includes(label)) throw new Error(`FIDE's list of ${label} is not out yet`);

const players: FideList['players'] = {};
for (const id of ids) {
  players[id] = parseFideProfile(await read(`profile/${id}`));
  await new Promise(resolve => setTimeout(resolve, 500));
}
writeFileSync('lib/events/fide-list.json', `{\n  "month": "${month}",\n  "players": {\n${ids.map(id => `    "${id}": ${JSON.stringify(players[id])}`).join(',\n')}\n  }\n}\n`);
console.log(`${ids.length} players, ${label}`);
