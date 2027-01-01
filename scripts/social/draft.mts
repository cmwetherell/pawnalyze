/**
 * Drafts a post for each event whose last session of play was worth one. It posts nothing. See docs/EVENTS.md.
 *   npx tsx scripts/social/draft.mts <folder> <slug or file.json> [...] [--round=N] [--all]
 * --round: as it stood after that round (0 is before the start). --all: also where the rules find nothing to tell.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

import type { EventData } from '@/lib/events/queries';
import { progressOf } from '@/lib/events/progress';
import { POST_LIMIT, postLength, storyAt } from '@/lib/events/story';
import { chartSvg, toPng } from './chart.mts';

const args = process.argv.slice(2);
const [folder, ...events] = args.filter(a => !a.startsWith('--'));
const round = args.find(a => a.startsWith('--round='))?.slice(8);
if (!folder || events.length === 0) throw new Error('usage: draft.mts <folder> <slug or file.json> [...] [--round=N] [--all]');

async function read(event: string): Promise<EventData> {
  if (event.endsWith('.json')) return JSON.parse(readFileSync(event, 'utf8')) as EventData;
  const res = await fetch(`https://www.pawnalyze.com/api/events/${event}`);
  if (!res.ok) throw new Error(`${event}: the site answered ${res.status}`);
  return await res.json() as EventData;
}

mkdirSync(folder, { recursive: true });
const pages: { svg: string; path: string }[] = [];
for (const event of events) {
  const { record, forecasts } = await read(event);
  const { done, live } = progressOf(record);
  const through = round === undefined ? done : Number(round);
  const story = storyAt(record, forecasts, through);
  if (!story) { console.log(`## ${basename(event)}: no forecast for round ${through} yet\n`); continue; }
  console.log(`## ${story.event}, round ${through}: ${story.kinds.join(', ') || 'nothing to tell'}${live ? ' (a round is on now)' : ''}`);
  if (story.kinds.length === 0 && !args.includes('--all')) { console.log(''); continue; }
  const path = join(folder, `${story.slug}-${String(through).padStart(2, '0')}`);
  pages.push({ svg: chartSvg(record, forecasts, story), path: `${path}.png` });
  writeFileSync(`${path}.txt`, `${story.text}\n`);
  console.log(`\n${story.text}\n\n[${postLength(story.text)} of ${POST_LIMIT} characters, ${path}.png]`);
  console.log(story.chances.slice(0, 8).map(c => `  ${c.rank}. ${c.name}: ${c.points} points, ${(c.before * 100).toFixed(1)}% to ${(c.now * 100).toFixed(1)}%`).join('\n'));
  if (story.results.length > 0) console.log(`  ${story.results.join('\n  ')}`);
  console.log('');
}
if (pages.length > 0) await toPng(pages);
