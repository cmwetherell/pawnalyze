import { Flag } from '@/components/ui/Flag';
import { LocalTime } from '@/components/ui/LocalTime';
import { Medal } from '@/components/ui/Medal';
import { Row } from '@/components/ui/Rows';
import { Tag } from '@/components/ui/Tag';
import { eventHref, type EventSummary } from '@/lib/events/queries';
import { formatPct } from '@/lib/format';
import { printName } from '@/lib/wrb/config';
import { groupOf, unitOf } from '@/lib/events/progress';
import { formatLine } from './EventPage';

/** The first day, as a leaf of a calendar. */
const StartDay = ({ iso }: { iso: string }) => (
  <span className="flex w-14 flex-col items-center text-center">
    <span className="sr-only">Starts </span>
    <span className="type-label text-ink-2"><LocalTime iso={iso} format="month" /></span>
    <span className="type-stat-sm text-ink tnum"><LocalTime iso={iso} format="date" /></span>
  </span>
);

/** For the last day of an event that is over. */
export const endedOn = (iso: string) => `ended ${new Date(iso).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}`;

/** An elite event in the index of simulations: its first day and the favorite, then the winner with a flag. */
export function EventRow({ event: e }: { event: EventSummary }) {
  // Without a favorite the announced field is not complete yet.
  const size = !e.first && e.kind === 'round-robin' ? Math.max(e.players, e.rounds / e.cycles + 1) : e.players;
  const name = e.first && printName(e.first.name, e.first.fed);
  const stage = e.over || e.done === 0 ? '' : `, after ${unitOf(e.kind)} ${e.done} of ${e.rounds}`;
  return (
    <Row
      href={eventHref(e.slug)} lead={e.winner && e.first ? <Flag code={e.first.fed} size="xl" decorative /> : <StartDay iso={e.startsAt} />} title={e.name}
      meta={<>{formatLine(e, size)}{stage}{e.winner && e.endedAt && `, ${endedOn(e.endedAt)}`}<br /><span className="text-ink-3">{e.winner ? `${name} won in ${e.location}.` : name && e.first?.chance ? `${name} is the favorite, at ${formatPct(e.first.chance, 0)}.` : size > e.players ? `${e.players} of ${size} players confirmed.` : e.location}</span></>}
      aside={e.winner && name ? <span className="inline-flex items-center gap-2"><Medal rank={1} decorative /><span className="sr-only">Winner: </span>{name}</span> : groupOf(e) === 'now' && <Tag tone={e.live ? 'live' : 'neutral'}>{e.live ? 'Live' : e.over ? 'Playoff' : 'In progress'}</Tag>}
    />
  );
}
