import { cacheLife } from 'next/cache';

import { formatPct } from '@/lib/format';
import { OgDuelCard, OgFacesCard, ogPhotos, type OgFace, type OgPhotos } from '@/lib/og/faces';
import { ogPng, ogResponse } from '@/lib/og/kit';
import { VENUE, WRB_EVENTS, formatPoints, printName } from './config';
import { lastCompleteRound, latestOdds, seqLabel } from './progress';
import { getWrbData, type WrbData } from './queries';
import { knockoutMatches, standings } from './standings';
import type { WrbEvent, WrbPlayer } from './types';

export { OG_SIZE } from '@/lib/og/kit';

/** Share card of a World Rapid or Blitz Championship: the favorites, then the first four or the final. */
export async function wrbOgImage(event: WrbEvent): Promise<Response> {
  return ogResponse(await wrbOgPng(event));
}

/** Cached, with the data's tag (see ogPng). */
async function wrbOgPng(event: WrbEvent) {
  'use cache';
  cacheLife('max');
  return ogPng(WRB_EVENTS[event].title, async () => {
    const data = await getWrbData(event);
    return wrbCard(event, data, await ogPhotos(wrbFaces(event, data)));
  }, 'Results, standings and every game');
}

const finalOf = (data: WrbData) => knockoutMatches(data.games).find(m => m.stage === 'final' && m.winner !== null);

function view(event: WrbEvent, data: WrbData) {
  const final = finalOf(data);
  const done = lastCompleteRound(data.rounds, data.games);
  const table = standings(data.players, data.games, done);
  const podium = WRB_EVENTS[event].kind === 'rapid' && done === WRB_EVENTS[event].rounds;
  // The winner of the final on the left, as on the page.
  const ids = final ? [final.winner as number, ...final.players.filter(id => id !== final.winner)]
    : podium ? table.slice(0, 4).map(s => s.fideId) : latestOdds(data.odds).odds.slice(0, 4).map(o => o.fideId);
  return { final, table, podium, ids };
}

export const wrbFaces = (event: WrbEvent, data: WrbData): number[] => view(event, data).ids;

export function wrbCard(event: WrbEvent, data: WrbData, photos: OgPhotos) {
  const { final, table, podium, ids } = view(event, data);
  const { title } = WRB_EVENTS[event];
  const people = ids.flatMap(id => data.players.find(p => p.fideId === id) ?? []);
  if (people.length === 0) throw new Error(`nobody to show for ${event}`);
  const at = (seq: number, id: number) => data.odds.find(o => o.seq === seq && o.fideId === id)?.pTitle;
  const before = (id: number) => { const p = at(0, id); return p === undefined ? undefined : `${formatPct(p, 0)} before round 1`; };
  const name = (p: WrbPlayer) => printName(p.name, p.fed);
  const face = (p: WrbPlayer, more: Pick<OgFace, 'value'> & Partial<OgFace>): OgFace => ({ fideId: p.fideId, name: p.name, fed: p.fed, ...more });

  if (final && people.length === 2) {
    const [a, b] = people;
    const score = final.players[0] === a.fideId ? final.score : [...final.score].reverse();
    const old = before(a.fideId);
    return (
      <OgDuelCard
        title={title} stage={`${name(a)} is world champion`} stageNote={VENUE} photos={photos} sides={[face(a, { value: '' }), face(b, { value: '' })]} share={null}
        score={score.map(s => formatPoints(s) || '0').join('–')} line={`The final${old ? `. ${name(a)}’s chance to win the title was ${old}` : ''}.`}
      />
    );
  }
  if (podium) {
    return (
      <OgFacesCard
        title={title} stage={`${name(people[0])} is world champion`} stageNote={VENUE} photos={photos}
        faces={people.map((p, i) => face(p, { value: formatPoints(table[i].points), unit: 'points', ...(i < 3 && { rank: (i + 1) as 1 | 2 | 3 }), note: before(p.fideId)?.replace(' before', ' to win before') }))}
      />
    );
  }
  const { seq } = latestOdds(data.odds);
  return <OgFacesCard title={`${title}: who wins?`} stage={seqLabel(seq ?? 0)} stageNote={VENUE} photos={photos} faces={people.map(p => face(p, { value: formatPct(at(seq ?? 0, p.fideId) ?? 0, 0) }))} />;
}
