import { Flag } from '@/components/ui/Flag';
import { LocalTime } from '@/components/ui/LocalTime';
import { Medal } from '@/components/ui/Medal';
import { Row } from '@/components/ui/Rows';
import { Tag } from '@/components/ui/Tag';
import { eventHref, type EventSummary } from '@/lib/events/queries';
import { formatPct } from '@/lib/format';
import { printName } from '@/lib/wrb/config';
import { unitOf } from '@/lib/events/progress';
import { formatLine } from './EventPage';

/** An elite event in the index of simulations: the favorite, then the winner. */
export function EventRow({ event: e }: { event: EventSummary }) {
  // Without a favorite the announced field is not complete yet.
  const size = !e.first && e.kind === 'round-robin' ? Math.max(e.players, e.rounds / e.cycles + 1) : e.players;
  const name = e.first && printName(e.first.name, e.first.fed);
  const stage = e.over || e.done === 0 ? '' : `, after ${unitOf(e.kind)} ${e.done} of ${e.rounds}`;
  return (
    <Row
      href={eventHref(e.slug)} lead={e.first && <Flag code={e.first.fed} size="xl" decorative />} title={e.name}
      meta={<>{formatLine(e, size)}{stage}{!e.over && e.done === 0 && <>, from <LocalTime iso={e.startsAt} format="day" /></>}<br /><span className="text-ink-3">{e.winner ? `${name} won in ${e.location}.` : name && e.first?.chance ? `${name} is the favorite, at ${formatPct(e.first.chance, 0)}.` : size > e.players ? `${e.players} of ${size} players confirmed.` : e.location}</span></>}
      aside={e.winner && name ? <span className="inline-flex items-center gap-2"><Medal rank={1} decorative /><span className="sr-only">Winner: </span>{name}</span> : <Tag tone={e.live ? 'live' : 'neutral'}>{e.live ? 'Live' : e.over ? 'Playoff' : e.done > 0 ? 'In progress' : 'Upcoming'}</Tag>}
    />
  );
}
