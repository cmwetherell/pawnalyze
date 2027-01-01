import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { EventPage, formatLine } from '@/components/events/EventPage';
import { lateOpen, placesOpen } from '@/lib/events/lineup';
import { favorites, latestForecast, progressOf, unitOf } from '@/lib/events/progress';
import { eventHref, getEvent, getEvents, getSiblings } from '@/lib/events/queries';
import { formatPct } from '@/lib/format';
import { pageMeta } from '@/lib/meta';
import { printName } from '@/lib/wrb/config';

type Props = { params: Promise<{ event: string }> };

/** Elite events that the site found by itself. Never empty: a build without one page cannot check the route. */
export async function generateStaticParams() {
  const events = await getEvents();
  return events.length ? events.slice(0, 6).map(e => ({ event: e.slug })) : [{ event: '-' }];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const data = await getEvent((await params).event);
  if (!data) return { title: 'Event not found | Pawnalyze' };
  const { config, players } = data.record;
  const { over, winner, done } = progressOf(data.record);
  const open = placesOpen(data.record);
  if (open > 0 && !lateOpen(data.record)) {
    const names = players.slice(0, 4).map(p => printName(p.name, p.fed)).join(', ');
    return pageMeta(`${config.name}: Players, Dates and Odds`, `${names} and more at the ${formatLine(config, players.length + open)} in ${config.location}. Confirmed players, dates and, once the field is complete, who wins.`, { path: eventHref(config.slug), image: 'site' });
  }
  const [top] = favorites(latestForecast(data.forecasts));
  const first = players.find(p => p.fideId === (winner ?? top?.fideId));
  const name = first && printName(first.name, first.fed);
  const says = over ? (winner !== null && name ? `${name} won. ` : '') : name && top ? `${name} is the favorite at ${formatPct(top.pTitle, 0)}${done > 0 ? ` after ${unitOf(config.kind)} ${done}` : ''}. ` : '';
  return pageMeta(`${config.name}: ${config.kind === 'match' ? (over ? 'Result and Games' : 'Live Odds and Games') : over ? 'Results and Standings' : 'Live Odds and Standings'}`, `${says}${formatLine(config, players.length + open)}: every game${config.kind === 'match' ? '' : ', the standings,'} and who wins, from simulations after every ${unitOf(config.kind)}.`, { path: eventHref(config.slug), image: 'site' });
}

export default async function Page({ params }: Props) {
  const data = await getEvent((await params).event);
  if (!data) notFound();
  return <EventPage {...data} siblings={await getSiblings(data.record.config.slug)} />;
}
