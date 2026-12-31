import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { EventPage, formatLine } from '@/components/events/EventPage';
import { latestForecast, progressOf } from '@/lib/events/progress';
import { eventHref, getEvent, getEvents } from '@/lib/events/queries';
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
  const top = latestForecast(data.forecasts)?.odds[0];
  const first = players.find(p => p.fideId === (winner ?? top?.fideId));
  const name = first && printName(first.name, first.fed);
  const says = over ? (winner !== null && name ? `${name} won. ` : '') : name && top ? `${name} is the favorite at ${formatPct(top.pTitle, 0)}${done > 0 ? ` after round ${done}` : ''}. ` : '';
  return pageMeta(`${config.name}: ${over ? 'Results and Standings' : 'Live Odds and Standings'}`, `${says}${formatLine(config, players.length)}: every game, the standings, and who wins, from simulations after every round.`, { path: eventHref(config.slug), image: 'site' });
}

export default async function Page({ params }: Props) {
  const data = await getEvent((await params).event);
  if (!data) notFound();
  return <EventPage {...data} />;
}
