import { cacheLife } from 'next/cache';

import { formatPct } from '@/lib/format';
import { OgDuelCard, OgFacesCard, ogPhotos, type OgFace, type OgPhotos } from '@/lib/og/faces';
import { ogPng, ogResponse } from '@/lib/og/kit';
import { formatPoints, printName } from '@/lib/wrb/config';
import type { WrbPlayer } from '@/lib/wrb/types';
import { favorites, forecastLabel, latestForecast, progressOf, unitOf } from './progress';
import { getEvent, type EventData } from './queries';
import { LIVE_SEQ } from './types';

export { OG_SIZE } from '@/lib/og/kit';

/** Share card of an elite event: the favorites and their chances; once it is over, the first four. */
export async function eventOgImage(slug: string): Promise<Response> {
  const data = await getEvent(slug);
  return data ? ogResponse(await eventOgPng(slug)) : new Response(null, { status: 404 });
}

/** Cached, with the event's own tag, so every new forecast redraws it the next time somebody asks for it (see ogPng). */
async function eventOgPng(slug: string) {
  'use cache';
  cacheLife('max');
  const data = await getEvent(slug);
  return ogPng(data?.record.config.name ?? 'Chess tournament odds', async () => {
    if (!data) throw new Error(`no event ${slug}`);
    // Without a photo that should be there the card is good, but not for long.
    return eventCard(data, await ogPhotos(facesFor(data), data.record.photos, () => cacheLife('hours')));
  }, 'Who wins, from simulations after every round');
}

const byRating = (players: WrbPlayer[]) => [...players].sort((a, b) => b.rating - a.rating || a.fideId - b.fideId);

/** Who is on the card. */
export function facesFor({ record, forecasts }: EventData): number[] {
  if (record.config.kind === 'match') return byRating(record.players).slice(0, 2).map(p => p.fideId);
  const { over, table } = progressOf(record);
  if (over) return table.slice(0, 4).map(s => s.fideId);
  const top = favorites(latestForecast(forecasts)).slice(0, 4).map(o => o.fideId);
  return top.length > 0 ? top : byRating(record.players).slice(0, 4).map(p => p.fideId);
}

/** "Jan 16 to 31, 2027" */
export function datesOf(startsAt: string, endsAt: string): string {
  const [a, b] = [new Date(startsAt), new Date(endsAt)];
  const day = (d: Date, month: boolean) => d.toLocaleDateString('en-US', { timeZone: 'UTC', day: 'numeric', ...(month ? { month: 'short' } : {}) });
  const same = a.getUTCMonth() === b.getUTCMonth();
  return `${day(a, true)}${a.toISOString().slice(0, 10) === b.toISOString().slice(0, 10) ? '' : ` to ${day(b, !same)}`}, ${b.getUTCFullYear()}`;
}

export function eventCard(data: EventData, photos: OgPhotos) {
  const { record, forecasts } = data;
  const { config, players } = record;
  const progress = progressOf(record);
  const { done, over, table, winner } = progress;
  const forecast = latestForecast(forecasts);
  const before = forecasts.find(f => f.seq === 0);
  const chance = (id: number, f = forecast) => f?.odds.find(o => o.fideId === id)?.pTitle ?? null;
  const points = (id: number) => formatPoints(table.find(s => s.fideId === id)?.points ?? 0) || '0';
  const people = facesFor(data).flatMap(id => players.find(p => p.fideId === id) ?? []);
  const champion = players.find(p => p.fideId === winner);
  const dates = datesOf(config.startsAt, config.endsAt);

  const unit = unitOf(config.kind);
  const stage = over ? (champion ? `${printName(champion.name, champion.fed)} wins` : 'Level for first, a playoff decides')
    : forecast?.seq === LIVE_SEQ || done > 0 ? `${forecastLabel(forecast?.seq ?? done, done, config.kind)} of ${config.rounds}` : dates;
  const shared = { stage, stageNote: !over && forecast ? `${forecast.sims.toLocaleString('en-US')} simulations` : over ? dates : config.location, photos };
  const was = (id: number) => { const p = chance(id, before); return p === null ? undefined : `${formatPct(p, 0)} to win before ${unit} 1`; };
  const face = (p: WrbPlayer): OgFace => {
    const c = chance(p.fideId);
    return { fideId: p.fideId, name: p.name, fed: p.fed, ...(c === null ? { value: String(p.rating) } : { value: formatPct(c, 0) }) };
  };

  if (config.kind === 'match' && people.length === 2) {
    const [a, b] = people;
    const old = champion && was(champion.fideId);
    return (
      <OgDuelCard
        {...shared} title={config.name} sides={[face(a), face(b)]} share={over ? null : chance(a.fideId)}
        score={done > 0 || over ? `${points(a.fideId)}–${points(b.fideId)}` : null}
        line={over ? (champion && old ? `${printName(champion.name, champion.fed)} had ${old.replace(' to win', '')}.` : undefined) : forecast ? 'Chance to win the match' : undefined}
      />
    );
  }
  if (over) {
    return (
      <OgFacesCard
        {...shared} title={config.name}
        faces={people.map((p, i): OgFace => ({ ...face(p), value: points(p.fideId), unit: 'points', note: was(p.fideId), ...(champion && i < 3 && { rank: (i + 1) as 1 | 2 | 3 }) }))}
      />
    );
  }
  return <OgFacesCard {...shared} title={forecast ? `${config.name}: who wins?` : config.name} faces={people.map(p => (forecast ? face(p) : { ...face(p), unit: 'rating' }))} />;
}
