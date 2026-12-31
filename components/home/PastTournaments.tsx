import { EventRow as EliteRow } from '@/components/events/EventRows';
import { Section } from '@/components/layout/Section';
import { Flag } from '@/components/ui/Flag';
import { FlagStack } from '@/components/ui/FlagStack';
import { Heading } from '@/components/ui/Heading';
import { Medal } from '@/components/ui/Medal';
import { Row, Rows } from '@/components/ui/Rows';
import { Tag } from '@/components/ui/Tag';
import { getEvents } from '@/lib/events/queries';
import { N_ROUNDS, OLYMPIAD_EVENTS, eventHref } from '@/lib/olympiad/config';
import { getOlympiadResult } from '@/lib/olympiad/result';
import type { OlympiadEvent } from '@/lib/olympiad/types';
import { TOURNAMENT_YEARS, type Tournament, type TournamentYear } from '@/lib/tournaments';
import { BLITZ_EVENTS, WRB_EVENTS, printName } from '@/lib/wrb/config';
import { champion, lastCompleteRound, latestOdds } from '@/lib/wrb/progress';
import { getWrbData } from '@/lib/wrb/queries';
import type { WrbEvent } from '@/lib/wrb/types';

const Meta = ({ description, facts }: { description: string; facts: string }) => <>{facts}<br /><span className="text-ink-3">{description}</span></>;

const Winner = ({ name }: { name: string }) => (
  <span className="inline-flex items-center gap-2"><Medal rank={1} decorative /><span className="sr-only">Winner: </span>{name}</span>
);

async function OlympiadRow({ event }: { event: OlympiadEvent }) {
  const cfg = OLYMPIAD_EVENTS[event];
  const r = await getOlympiadResult(event);
  const stage = r.state === 'final'
    ? `${r.nTeams} teams`
    : r.nSims === null ? 'sims coming soon' : `${r.round > 0 ? `round ${r.round} of ${N_ROUNDS}` : 'pre-tournament'}, ${r.nSims.toLocaleString('en-US')} sims`;
  return (
    <Row
      href={eventHref(event)}
      lead={r.leader && <Flag code={r.leader.fedCode} size="xl" decorative />}
      title={cfg.shortTitle}
      meta={<Meta description={cfg.description} facts={`${cfg.format}, ${stage}`} />}
      aside={
        <>
          {r.state === 'final' ? r.leader && <Winner name={r.leader.name} /> : <Tag tone={r.state === 'live' ? 'live' : 'neutral'}>{r.state === 'live' ? 'Live' : 'Upcoming'}</Tag>}
          {r.teams.length > 0 && <FlagStack size="sm" items={r.teams.map(t => ({ code: t.fedCode, name: t.name }))} more={Math.max(0, r.nTeams - r.teams.length)} label={r.state === 'final' ? 'Medalists' : 'Top seeds'} />}
        </>
      }
    />
  );
}

const EventRow = ({ event: e }: { event: Tournament }) => (
  <Row
    href={e.href}
    lead={<Flag code={e.winner.flag} size="xl" decorative />}
    title={e.name}
    meta={<Meta description={e.description} facts={e.format} />}
    aside={<Winner name={e.winner.name} />}
  />
);

/** The blitz championships read their state from their own tables: the title favorite, then the champion. */
async function BlitzRow({ event }: { event: WrbEvent }) {
  const cfg = WRB_EVENTS[event];
  const { players, rounds, games, odds } = await getWrbData(event);
  const winnerId = champion(games);
  const first = players.find(p => p.fideId === (winnerId ?? latestOdds(odds).odds[0]?.fideId));
  const name = first && printName(first.name, first.fed);
  const done = lastCompleteRound(rounds, games);
  const live = rounds.some(r => r.status === 'live');
  const stage = winnerId !== null || done === 0 ? '' : done === cfg.rounds ? ', knockout under way' : `, after round ${done} of ${cfg.rounds}`;
  return (
    <Row
      href={cfg.href}
      lead={first && <Flag code={first.fed} size="xl" decorative />}
      title={cfg.title}
      meta={<Meta description={winnerId === null ? `${name ? `${name} is the title favorite. ` : ''}Live boards and title odds after every round.` : `${name} won the knockout in Istanbul.`} facts={`${cfg.rounds}-round Swiss and a knockout${stage}`} />}
      aside={winnerId !== null && name ? <Winner name={name} /> : <Tag tone={live ? 'live' : 'neutral'}>{live ? 'Live' : 'In progress'}</Tag>}
    />
  );
}

export async function PastTournaments() {
  const elite = await getEvents();
  // Those still to be decided stand on their own, the next one first.
  const coming = elite.filter(e => !e.over).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const decided = elite.filter(e => e.over);
  const yearOf = (iso: string) => new Date(iso).getUTCFullYear();
  const known = new Set(TOURNAMENT_YEARS.map(y => y.year));
  const years: TournamentYear[] = [...new Set(decided.map(e => yearOf(e.startsAt)))].filter(y => !known.has(y)).map(year => ({ year, olympiads: [], events: [] }));
  return (
    <Section title="Tournaments">
      <div className="flex flex-col gap-12">
        {coming.length > 0 && (
          <div>
            <Heading level={3} style="h3" className="mb-4">{coming.some(e => e.live || e.done > 0) ? 'On now and upcoming' : 'Upcoming'}</Heading>
            <Rows label="Upcoming tournaments">{coming.map(e => <EliteRow key={e.slug} event={e} />)}</Rows>
          </div>
        )}
        {[...years, ...TOURNAMENT_YEARS].sort((a, b) => b.year - a.year).map(y => (
          <div key={y.year}>
            <Heading level={3} style="h3" className="mb-4">{y.year}</Heading>
            <Rows label={`Tournaments of ${y.year}`}>
              {decided.filter(e => yearOf(e.startsAt) === y.year).map(e => <EliteRow key={e.slug} event={e} />)}
              {y.year === 2026 && BLITZ_EVENTS.map(e => <BlitzRow key={e} event={e} />)}
              {y.olympiads.map(o => <OlympiadRow key={o} event={o} />)}
              {y.events.map(e => <EventRow key={e.href} event={e} />)}
            </Rows>
          </div>
        ))}
      </div>
    </Section>
  );
}
