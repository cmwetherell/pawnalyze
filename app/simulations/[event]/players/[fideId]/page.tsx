import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { EventPlayerPage } from '@/components/events/EventPlayerPage';
import { eventHref, getEvent, getEvents } from '@/lib/events/queries';
import { pageMeta } from '@/lib/meta';
import { printName } from '@/lib/wrb/config';

type Props = { params: Promise<{ event: string; fideId: string }> };

/** Everyone else renders on demand, from shared caches. Never empty: a build without one page cannot check the route. */
export async function generateStaticParams() {
  const params = (await getEvents()).slice(0, 4).flatMap(e => (e.first ? [{ event: e.slug, fideId: String(e.first.fideId) }] : []));
  return params.length ? params : [{ event: '-', fideId: '0' }];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { event, fideId } = await params;
  const data = await getEvent(event);
  const player = data?.record.players.find(p => p.fideId === Number(fideId));
  if (!data || !player) return { title: 'Player not found | Pawnalyze' };
  const name = `${player.title ? `${player.title} ` : ''}${printName(player.name, player.fed)}`;
  return pageMeta(`${name} · ${data.record.config.name}`, `${name} at the ${data.record.config.name}: place, chances and every game with replay.`, { path: `${eventHref(event)}/players/${player.fideId}`, image: 'site' });
}

export default async function Page({ params }: Props) {
  const { event, fideId } = await params;
  const data = await getEvent(event);
  if (!data?.record.players.some(p => p.fideId === Number(fideId))) notFound();
  return <EventPlayerPage data={data} fideId={Number(fideId)} />;
}
