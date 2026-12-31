import { HeroEnter } from '@/components/layout/HeroEnter';
import { Section } from '@/components/layout/Section';
import { Button } from '@/components/ui/Button';
import { Heading } from '@/components/ui/Heading';
import { HeadingLink } from '@/components/ui/HeadingLink';
import { LiveDot } from '@/components/ui/LiveDot';
import { LocalTime } from '@/components/ui/LocalTime';
import { forecastLabel, latestForecast, progressOf, unitOf, type Progress } from '@/lib/events/progress';
import { eventHref, type EventData } from '@/lib/events/queries';
import { formatPoints, printName, roundLabel } from '@/lib/wrb/config';
import { EventFaces } from './EventFaces';
import { MatchFaces } from './MatchFaces';

/** "Vincent Keymer won with 9 points" */
function resultOf({ config, players }: EventData['record'], { winner, table }: Progress): string {
  const p = players.find(x => x.fideId === winner);
  if (!p) return 'Level for first, a playoff decides';
  return config.kind === 'match' ? `${printName(p.name, p.fed)} won the match` : `${printName(p.name, p.fed)} won with ${formatPoints(table[0].points)} points`;
}

/** The elite event on now, next or last, first on the home page. */
export function EventFeature({ data }: { data: EventData }) {
  const { record, forecasts } = data;
  const { config } = record;
  const progress = progressOf(record);
  const latest = latestForecast(forecasts);
  const href = eventHref(config.slug);
  const live = record.rounds.find(r => r.status === 'live');
  const next = record.rounds.find(r => r.status === 'scheduled' && r.startsAt);
  const status = progress.over ? resultOf(record, progress) : live ? <LiveDot label={`${roundLabel(live.stage, live.number, unitOf(config.kind))} is live`} /> : next ? <>{roundLabel(next.stage, next.number, unitOf(config.kind))}: <LocalTime iso={next.startsAt as string} /></> : <>Starts <LocalTime iso={config.startsAt} format="day" /></>;
  return (
    <Section layout="plain" rule={false} label={config.name}>
      <HeroEnter>
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-t border-line pt-4">
          <HeadingLink href={href}><Heading level={2} style="h3">{config.name}</Heading></HeadingLink>
          <div className="type-small text-ink-2">{status}</div>
        </div>
        {config.kind === 'match' ? <MatchFaces record={record} progress={progress} forecast={latest} variant="feature" /> : <EventFaces record={record} progress={progress} forecast={latest} />}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
          {latest && !progress.over && <p className="type-small text-ink-3">Chance to win, from {latest.sims.toLocaleString('en-US')} simulations. {forecastLabel(latest.seq, progress.done, config.kind)}.</p>}
          <Button variant="primary" live={Boolean(live)} href={href}>{progress.over ? 'See how it ended' : live ? 'Watch the boards live' : 'See all the odds'}</Button>
        </div>
      </HeroEnter>
    </Section>
  );
}
