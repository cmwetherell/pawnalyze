/**
 * Reads FIDE's three rating lists of a month and writes what the site needs of them: npx tsx scripts/ratings/fide.mts OUT [month] [--new-only]
 * .github/workflows/fide-ratings.yml runs it and publishes OUT/fide-<month>.json. Nothing is written when the list fails a check
 * or says the same as the published one. --new-only leaves
 * FIDE alone when the month is published already. OUT/doubts.txt names announced players whose FIDE ID looks wrong. Needs `unzip`.
 */
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

import { ANNOUNCED } from '@/lib/events/series';
import { publishedUrl } from '@/lib/events/source';
import { CLOCKS, doubtsOf, faultsOf, isStrong, monthOf, rowReader, stampOf, type Clock, type PublishedList } from '@/lib/ratings/fide';

const FILE: Record<Clock, string> = { classical: 'standard', rapid: 'rapid', blitz: 'blitz' };
const TRIES = 4;
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** The dated file of one list; null while FIDE has not put it up. */
async function download(clock: Clock, month: string): Promise<{ path: string; modified: string } | null> {
  const url = `https://ratings.fide.com/download/${FILE[clock]}_${stampOf(month).toLowerCase()}frl.zip`;
  for (let n = 1; ; n++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'chess-event-sync/1.0' }, signal: AbortSignal.timeout(180_000) });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const path = join(tmpdir(), `${clock}-${month}.zip`);
      writeFileSync(path, Buffer.from(await res.arrayBuffer()));
      const expected = Number(res.headers.get('content-length'));
      if (expected && statSync(path).size !== expected) throw new Error('cut off');
      // Checks the checksum of the whole file.
      execFileSync('unzip', ['-tqq', path]);
      return { path, modified: new Date(res.headers.get('last-modified') ?? Date.now()).toISOString() };
    } catch (err) {
      const e = err as Error & { cause?: { code?: string } };
      console.warn(`${url}, try ${n}: ${e.message}${e.cause?.code ? ` (${e.cause.code})` : ''}`);
      if (n === TRIES) throw new Error(`${url} cannot be read`);
      await wait(n * 15_000);
    }
  }
}

const published = async (month: string): Promise<PublishedList | null> => {
  const res = await fetch(publishedUrl(month));
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status} for the published list of ${month}`);
  return await res.json() as PublishedList;
};

async function build(month: string, out: string): Promise<'absent' | 'same' | 'new' | 'published already'> {
  const now = await published(month);
  if (now && newOnly) return 'published already';
  const files: Partial<Record<Clock, { path: string; modified: string }>> = {};
  for (const clock of CLOCKS) {
    const file = await download(clock, month);
    // All three or none: they go up within minutes of each other.
    if (!file) return 'absent';
    files[clock] = file;
  }
  const [y, m] = month.split('-').map(Number);
  const before = await published(monthOf(Date.UTC(y, m - 2, 1)));
  const announced = ANNOUNCED.filter(a => Date.parse(a.config.endsAt) > Date.now()).flatMap(a => a.field);
  // Who was there last month stays, so that nobody disappears by losing a few points.
  const wanted = new Set([...announced.map(f => f.fideId), ...Object.keys(before?.players ?? {}).map(Number)]);
  const names = new Map<number, string>();
  const list: PublishedList = { v: 1, month, modified: CLOCKS.map(c => files[c]!.modified).sort().at(-1)!, rows: { classical: 0, rapid: 0, blitz: 0 }, players: {} };
  // First who is strong in any of the three, then their ratings in all of them.
  for (const pass of ['who', 'what'] as const) for (const [i, clock] of CLOCKS.entries()) {
    const unzip = spawn('unzip', ['-p', files[clock]!.path], { stdio: ['ignore', 'pipe', 'inherit'] });
    unzip.stdout.setEncoding('latin1');
    let read: ReturnType<typeof rowReader> | null = null;
    const seen = new Set<number>();
    for await (const line of createInterface({ input: unzip.stdout, crlfDelay: Infinity })) {
      if (!read) { read = rowReader(line, month); continue; }
      if (!line.trim()) continue;
      const row = read(line);
      if (pass === 'who') { if (seen.has(row.id)) throw new Error(`${row.id} is in the ${clock} list twice`); seen.add(row.id); if (isStrong(row)) wanted.add(row.id); continue; }
      list.rows[clock]++;
      if (!wanted.has(row.id)) continue;
      names.set(row.id, row.name);
      const p = (list.players[row.id] ??= [row.title, null, null, null]);
      p[i + 1] = row.rating;
    }
  }
  const faults = faultsOf(list, before);
  if (faults.length > 0) throw new Error(`the list of ${month} is not published:\n  ${faults.join('\n  ')}`);
  const doubts = doubtsOf(list, names, announced);
  if (doubts.length > 0) writeFileSync(join(out, 'doubts.txt'), `${[...new Set(doubts)].join('\n')}\n`);
  console.log(`${month}: ${Object.keys(list.players).length} players of ${CLOCKS.map(c => `${list.rows[c]} ${c}`).join(', ')}; ${before ? 'compared with the month before' : 'NO month before to compare with'}; ${doubts.length} doubts`);
  // FIDE writes the files again every evening; only a changed player counts as news.
  if (now && JSON.stringify(now.players) === JSON.stringify(list.players)) return 'same';
  writeFileSync(join(out, `fide-${month}.json`), JSON.stringify(list));
  return 'new';
}

const newOnly = process.argv.includes('--new-only');
const [out, asked] = process.argv.slice(2).filter(a => a && !a.startsWith('--'));
mkdirSync(out, { recursive: true });
const today = new Date();
const month = asked ?? monthOf(today.getTime());
const state = await build(month, out);
console.log(`${month}: ${state}`);
if (state === 'absent' && (asked || today.getUTCDate() >= 3)) throw new Error(`FIDE has no list of ${month}`);
// It can come a day or two early.
if (!asked && today.getUTCDate() >= 28) { const next = monthOf(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 1)); console.log(`${next}: ${await build(next, out)}`); }
