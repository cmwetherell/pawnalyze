/**
 * Reads FIDE's three rating lists of a month and writes what the site needs of them to lib/ratings/list.json:
 * npx tsx scripts/ratings/fide.mts [month]
 * The recurring check runs it, as FIDE cannot be reached from Vercel or GitHub Actions. The file stays as it is when the new
 * list fails a check, or when it changes nothing for the announced players, so that a commit is worth a deployment. Needs `unzip`.
 */
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

import { ANNOUNCED } from '@/lib/events/series';
import { CLOCKS, doubtsOf, faultsOf, isStrong, monthOf, rowReader, stampOf, type Clock, type PublishedList } from '@/lib/ratings/fide';

const FILE: Record<Clock, string> = { classical: 'standard', rapid: 'rapid', blitz: 'blitz' };
const OUT = 'lib/ratings/list.json';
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

async function build(month: string, before: PublishedList): Promise<'absent' | 'same' | 'new'> {
  const files: Partial<Record<Clock, { path: string; modified: string }>> = {};
  for (const clock of CLOCKS) {
    const file = await download(clock, month);
    // All three or none: they go up within minutes of each other.
    if (!file) return 'absent';
    files[clock] = file;
  }
  const announced = ANNOUNCED.filter(a => Date.parse(a.config.endsAt) > Date.now()).flatMap(a => a.field);
  // Who was there before stays, so that nobody disappears by losing a few points.
  const wanted = new Set([...announced.map(f => f.fideId), ...Object.keys(before.players).map(Number)]);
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
  if (faults.length > 0) throw new Error(`the list of ${month} is not used:\n  ${faults.join('\n  ')}`);
  const doubts = doubtsOf(list, names, announced);
  if (doubts.length > 0) { process.exitCode = 1; console.error(`Look at these FIDE IDs in lib/events/series.ts:\n  ${[...new Set(doubts)].join('\n  ')}`); }
  console.log(`${month}: ${Object.keys(list.players).length} players of ${CLOCKS.map(c => `${list.rows[c]} ${c}`).join(', ')}; compared with ${before.month}`);
  // FIDE writes the files again every evening.
  if (before.month === month && announced.every(f => JSON.stringify(before.players[f.fideId]) === JSON.stringify(list.players[f.fideId]))) return 'same';
  // A player a line, so that a change can be read.
  const { players, ...head } = list;
  writeFileSync(OUT, `${JSON.stringify(head).slice(0, -1)},"players":{\n${Object.entries(players).map(([id, p]) => `"${id}":${JSON.stringify(p)}`).join(',\n')}\n}}\n`);
  return 'new';
}

const today = new Date();
const month = process.argv[2] ?? monthOf(today.getTime());
const state = await build(month, JSON.parse(readFileSync(OUT, 'utf8')) as PublishedList);
console.log(`${month}: ${state === 'absent' ? 'FIDE has no list yet' : state === 'same' ? 'nothing new for the announced players' : `written to ${OUT}`}`);
if (state === 'absent' && (process.argv[2] || today.getUTCDate() >= 3)) process.exitCode = 1;
