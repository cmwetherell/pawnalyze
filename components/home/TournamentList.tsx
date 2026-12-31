import { EventRow as EliteRow, endedOn } from '@/components/events/EventRows';
import { Section } from '@/components/layout/Section';
import { Flag } from '@/components/ui/Flag';
import { FlagStack } from '@/components/ui/FlagStack';
import { Medal } from '@/components/ui/Medal';
import { Row, Rows } from '@/components/ui/Rows';
import { groupOf } from '@/lib/events/progress';
import { getEvents, type EventSummary } from '@/lib/events/queries';
import { OLYMPIAD_EVENTS, eventHref } from '@/lib/olympiad/config';
import { getOlympiadResult } from '@/lib/olympiad/result';
import type { OlympiadEvent } from '@/lib/olympiad/types';
import { FINISHED, type Tournament } from '@/lib/tournaments';

const Meta = ({ description, facts, endedAt }: { description: string; facts: string; endedAt: string }) => <>{facts}, {endedOn(endedAt)}<br /><span className="text-ink-3">{description}</span></>;

const Winner = ({ name }: { name: string }) => (
  <span className="inline-flex items-center gap-2"><Medal rank={1} decorative /><span className="sr-only">Winner: </span>{name}</span>
);

async function OlympiadRow({ event }: { event: OlympiadEvent }) {
  const cfg = OLYMPIAD_EVENTS[event];
  const r = await getOlympiadResult(event);
  return (
    <Row
      href={eventHref(event)}
      lead={r.leader && <Flag code={r.leader.fedCode} size="xl" decorative />}
      title={cfg.shortTitle}
      meta={<Meta description={cfg.description} facts={`${cfg.format}, ${r.nTeams} teams`} endedAt={cfg.endDate} />}
      aside={
        <>
          {r.leader && <Winner name={r.leader.name} />}
          {r.teams.length > 0 && <FlagStack size="sm" items={r.teams.map(t => ({ code: t.fedCode, name: t.name }))} more={Math.max(0, r.nTeams - r.teams.length)} label="Medalists" />}
        </>
      }
    />
  );
}

const FinishedRow = ({ event: e }: { event: Tournament }) => (
  <Row
    href={e.href}
    lead={<Flag code={e.winner.flag} size="xl" decorative />}
    title={e.name}
    meta={<Meta description={e.description} facts={e.format} endedAt={e.endedAt} />}
    aside={<Winner name={e.winner.name} />}
  />
);

/** Every simulated event: what is on now, what comes next, and what is over with the latest first. */
export async function TournamentList() {
  const elite = await getEvents();
  // The same day: the open event first.
  const byStart = (a: EventSummary, b: EventSummary) => a.startsAt.slice(0, 10).localeCompare(b.startsAt.slice(0, 10)) || Number(a.section === 'women') - Number(b.section === 'women');
  const now = elite.filter(e => groupOf(e) === 'now').sort(byStart);
  const coming = elite.filter(e => groupOf(e) === 'upcoming').sort(byStart);
  const past = [
    ...elite.filter(e => groupOf(e) === 'past').map(e => ({ key: e.slug, at: e.endedAt ?? e.endsAt, row: <EliteRow key={e.slug} event={e} /> })),
    ...FINISHED.map(e => ({ key: e.href, at: e.endedAt, row: <FinishedRow key={e.href} event={e} /> })),
    ...(['open', 'women'] as const).map(o => ({ key: o, at: OLYMPIAD_EVENTS[o].endDate, row: <OlympiadRow key={o} event={o} /> })),
  ].sort((a, b) => b.at.slice(0, 10).localeCompare(a.at.slice(0, 10)));
  return (
    <>
      {now.length > 0 && <Section title="On now"><Rows label="Tournaments on now">{now.map(e => <EliteRow key={e.slug} event={e} />)}</Rows></Section>}
      {coming.length > 0 && <Section title="Upcoming"><Rows label="Upcoming tournaments">{coming.map(e => <EliteRow key={e.slug} event={e} />)}</Rows></Section>}
      <Section title="Past"><Rows label="Past tournaments">{past.map(p => p.row)}</Rows></Section>
    </>
  );
}
