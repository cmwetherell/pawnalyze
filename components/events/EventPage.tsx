import Link from 'next/link';

import { LineChart } from '@/components/charts/LineChart';
import { Page } from '@/components/layout/Page';
import { PageHead } from '@/components/layout/PageHead';
import { Section } from '@/components/layout/Section';
import { Explainer } from '@/components/ui/Explainer';
import { Flag } from '@/components/ui/Flag';
import { LocalTime } from '@/components/ui/LocalTime';
import { Meter } from '@/components/ui/Meter';
import { Row, Rows } from '@/components/ui/Rows';
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';
import { Tag } from '@/components/ui/Tag';
import { TextLink } from '@/components/ui/TextLink';
import { BlitzLive } from '@/components/wrb/BlitzLive';
import { StandingsTable } from '@/components/wrb/StandingsTable';
import { eventModel } from '@/lib/events/model';
import { forecastLabel, historyOf, latestForecast, progressOf, type Progress } from '@/lib/events/progress';
import { eventHref, type EventData } from '@/lib/events/queries';
import { LIVE_SEQ, type EventForecast, type EventRecord } from '@/lib/events/types';
import { formatPct } from '@/lib/format';
import { seriesTone } from '@/lib/theme/tones';
import { familyName, formatPoints, printName, roundLabel } from '@/lib/wrb/config';
import type { LiveRound } from '@/lib/wrb/live';
import type { WrbPlayer, WrbRound } from '@/lib/wrb/types';
import { EventFaces, EventPhotoCredits, facesOf } from './EventFaces';

const CHART_LINES = 6;
const FIRST_PLACES = 20;
const nameOf = (p: WrbPlayer) => printName(p.name, p.fed);
const list = (names: string[]) => (names.length < 2 ? names.join() : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

export const formatLine = ({ kind, cycles, rounds }: Pick<EventRecord['config'], 'kind' | 'cycles' | 'rounds'>, players: number) => (kind === 'swiss' ? `${rounds}-round Swiss` : `${players}-player ${cycles === 2 ? 'double ' : ''}round-robin`);

const toLive = (r: WrbRound): LiveRound => ({ id: r.roundId, stage: r.stage, number: r.number, startsAt: r.startsAt ? Date.parse(r.startsAt) : null, ongoing: r.status === 'live', finished: r.status === 'finished' });

/** Any elite event: a round-robin or a Swiss, before, during and after it. Everything on it comes from the elite_* tables. */
export function EventPage({ record, forecasts }: EventData) {
  const { config, players, rounds } = record;
  const href = eventHref(config.slug);
  const progress = progressOf(record);
  const { done, over, live, table, winner, tied } = progress;
  const byId = new Map(players.map(p => [p.fideId, p]));
  const latest = latestForecast(forecasts);
  const champion = winner === null ? undefined : byId.get(winner);
  const favorite = latest?.odds[0] && byId.get(latest.odds[0].fideId);
  const chance = latest?.odds[0] ? formatPct(latest.odds[0].pTitle, 0) : '';

  const status = over ? { text: 'Finished', done: true } : live ? { text: 'Live', live: true } : done > 0 ? { text: `After round ${done} of ${config.rounds}` } : { text: 'Upcoming' };
  const level = table.filter(s => s.points === table[0]?.points);
  const lead = champion ? `${nameOf(champion)} won with ${formatPoints(table[0].points)} points from ${config.rounds} rounds.`
    : over ? `${list(tied.map(id => nameOf(byId.get(id) as WrbPlayer)))} finished level on ${formatPoints(table[0].points)} points. A playoff decides.`
      : done > 0 ? (
        <>
          {level.length > 3 ? `${level.length} players share the lead` : `${list(level.map(s => nameOf(s.player)))} ${level.length > 1 ? 'share the lead' : 'leads'}`} with {formatPoints(level[0].points)} points from {done} {done === 1 ? 'round' : 'rounds'}.
          {favorite && <> {nameOf(favorite)} is the favorite, at {chance}.</>}
        </>
      )
        : favorite ? `${nameOf(favorite)} is the favorite before round 1, at ${chance}.` : undefined;
  const faces = facesOf(latest, progress);

  return (
    <Page kind="dashboard">
      <PageHead
        title={config.name} crumbs={[{ label: 'Simulations', href: '/simulations' }, { label: config.name }]}
        status={<Tag tone={status.live ? 'live' : 'neutral'} icon={status.done ? 'check' : undefined}>{status.text}</Tag>}
        lead={lead} foldLead
        facts={[
          formatLine(config, players.length),
          ...(config.kind === 'swiss' ? [`${players.length} players`] : []),
          ...(config.location ? [config.location] : []),
          <span key="dates"><LocalTime iso={config.startsAt} format="day" /> to <LocalTime iso={config.endsAt} format="day" /></span>,
          ...(config.timeControl ? [config.timeControl] : []),
          ...(config.tourId ? [<TextLink key="lichess" tap href={`https://lichess.org/broadcast/-/${config.tourId}`}>Lichess broadcast</TextLink>] : []),
          ...(config.website ? [<TextLink key="site" tap href={config.website}>Official site</TextLink>] : []),
        ]}
      />
      {faces.length > 2 && (
        <Section id="contenders" rule={false} title={over ? 'The final table' : 'The favorites'} finding={over || !latest ? undefined : `Chance to win the event. ${forecastLabel(latest.seq, done)}.`}>
          <EventFaces record={record} progress={progress} forecast={latest} />
        </Section>
      )}
      {config.tourId && rounds.length > 0 && record.games.length > 0 && <BlitzLive base={href} tours={[config.tourId]} initial={rounds.map(toLive)} over={over} />}
      {latest && !over && <Odds record={record} forecast={latest} progress={progress} byId={byId} />}
      <History record={record} forecasts={historyOf(forecasts)} progress={progress} byId={byId} />
      {done > 0 && (
        <Section
          id="standings" title={over ? 'Final standings' : `Standings after round ${done}`} layout="wide"
          finding={config.spots ? `The first ${config.spots.n} win ${config.spots.label}.` : undefined}
          note={`Results from Lichess. Players level on points are in the order of ${config.kind === 'swiss' ? 'Lichess’s table' : 'their Sonneborn-Berger score'}, which can differ from the official one.`}
        >
          <StandingsTable base={href} rows={table} label="Standings" first={FIRST_PLACES} medals={over && winner !== null} qualify={config.spots?.n} tiebreak={config.kind === 'swiss' ? 'Buchholz' : 'S-B'} />
        </Section>
      )}
      <Schedule rounds={rounds} />
      <Method record={record} sims={latest?.sims ?? 0} />
      <EventPhotoCredits record={record} ids={faces} />
    </Page>
  );
}

interface PartProps { record: EventRecord; progress: Progress; byId: Map<number, WrbPlayer> }

function Odds({ record: { config }, forecast, progress: { done, table }, byId }: PartProps & { forecast: EventForecast }) {
  const rows = config.kind === 'swiss' ? forecast.odds.slice(0, FIRST_PLACES) : forecast.odds;
  const [a, b] = rows.map(o => byId.get(o.fideId));
  const place = new Map(table.map(s => [s.fideId, s]));
  const href = eventHref(config.slug);
  return (
    <Section
      id="odds" title="Who wins"
      finding={a && (
        <>
          <strong className="font-medium text-ink">{nameOf(a)} wins {formatPct(rows[0].pTitle, 0)} of the simulations</strong>
          {b && <>, {nameOf(b)} {formatPct(rows[1].pTitle, 0)}</>}. {forecastLabel(forecast.seq, done)}, {forecast.sims.toLocaleString('en-US')} simulations.
        </>
      )}
      note="Updated while a round is played, as its games end."
    >
      <Table label="Chances to win">
        <THead>
          <Tr>
            <Th>Player</Th>
            <Th align="right" priority={2}>Rating</Th>
            {done > 0 && <Th align="right" priority={2}>Points</Th>}
            <Th align="right" priority={2}>Expected</Th>
            <Th align="right">Top {config.spots?.n ?? 3}</Th>
            <Th align="right" width={90}>First</Th>
            <Th priority={3} width="24%"><span className="sr-only">Chance as a bar</span></Th>
          </Tr>
        </THead>
        <TBody>
          {rows.map(o => {
            const p = byId.get(o.fideId);
            if (!p) return null;
            return (
              <Tr key={o.fideId} href={`${href}/players/${o.fideId}`}>
                <Td header lead={<Flag code={p.fed} decorative />}><Link href={`${href}/players/${o.fideId}`} prefetch={false}>{nameOf(p)}</Link></Td>
                <Td align="right" priority={2} muted>{p.rating}</Td>
                {done > 0 && <Td align="right" priority={2}>{formatPoints(place.get(o.fideId)?.points ?? 0) || '0'}</Td>}
                <Td align="right" priority={2}>{o.points.toFixed(1)}</Td>
                <Td align="right">{formatPct(o.pTop, 0)}</Td>
                <Td align="right" className="font-medium">{formatPct(o.pTitle)}</Td>
                <Td priority={3}><Meter value={o.pTitle} max={Math.max(0.5, rows[0].pTitle)} /></Td>
              </Tr>
            );
          })}
        </TBody>
      </Table>
    </Section>
  );
}

function History({ forecasts, progress: { done, winner }, byId }: PartProps & { forecasts: EventForecast[] }) {
  if (forecasts.length < 3) return null;
  const value = (f: EventForecast, id: number) => f.odds.find(o => o.fideId === id)?.pTitle ?? 0;
  const last = forecasts[forecasts.length - 1];
  const ids = [...new Set(forecasts.flatMap(f => f.odds.map(o => o.fideId)))];
  const peak = new Map(ids.map(id => [id, Math.max(...forecasts.map(f => value(f, id)))]));
  // The likeliest now, then those who once were.
  const shown = ids.sort((a, b) => value(last, b) - value(last, a) || (peak.get(b) as number) - (peak.get(a) as number)).slice(0, CHART_LINES);
  const top = byId.get(shown[0]);
  if (!top) return null;
  const label = (f: EventForecast) => forecastLabel(f.seq, done);
  return (
    <Section id="history" title="How the odds moved" finding={`${nameOf(top)} went from ${formatPct(value(forecasts[0], shown[0]), 0)} before round 1 to ${formatPct(value(last, shown[0]), 0)}.`}>
      <LineChart
        caption="Chance to win, after each round" ariaLabel={`Chance to win after each round. ${nameOf(top)} is now at ${formatPct(value(last, shown[0]))}.`}
        series={shown.flatMap((id, i) => {
          const p = byId.get(id);
          return p ? [{ id: String(id), label: familyName(p.name), values: forecasts.map(f => value(f, id)), tone: seriesTone(i), emphasis: winner === id ? 'strong' as const : 'normal' as const }] : [];
        })}
        x={{ labels: forecasts.map(f => (f.seq === 0 ? 'Pre' : f.seq === LIVE_SEQ ? 'Now' : String(f.seq))), titles: forecasts.map(label) }}
        y={{ min: 0, format: 'pct0' }} height={{ desktop: 360, phone: 280 }}
        table={{ columns: ['After', ...shown.map(id => familyName(byId.get(id)?.name ?? ''))], rows: forecasts.map(f => [label(f), ...shown.map(id => formatPct(value(f, id)))]) }}
      />
    </Section>
  );
}

function Schedule({ rounds }: { rounds: WrbRound[] }) {
  const left = rounds.filter(r => r.status !== 'finished' && r.startsAt);
  if (left.length === 0) return null;
  return (
    <Section id="schedule" title="Still to play" finding="Times are your own.">
      <Rows label="Rounds to come" className="sm:grid sm:grid-cols-2 sm:gap-x-12">
        {left.map(r => <Row key={r.roundId} size="sm" title={roundLabel(r.stage, r.number)} value={<LocalTime iso={r.startsAt as string} />} />)}
      </Rows>
    </Section>
  );
}

function Method({ record: { config }, sims }: { record: EventRecord; sims: number }) {
  const model = eventModel(config);
  const swiss = config.kind === 'swiss';
  const ties = config.playoff ? 'Players level for first meet in a playoff, where the stronger one has a small edge.' : `Players level on points are ranked by ${swiss ? 'Buchholz' : 'Sonneborn-Berger'}.`;
  return (
    <Section
      id="method" title="How the odds are made" layout="plain"
    >
      <Explainer
        columns={3}
        items={[
          { title: 'Each game', body: `Win, draw and loss chances come from the Elo gap, with ${model.whiteEdge} points for White and ${Math.round(model.drawRate * 100)}% draws between equals, fewer as the gap grows.` },
          { title: 'Each player', body: `A player starts at the FIDE ${config.clock === 'classical' ? 'rating' : `${config.clock} rating`}. The games of this event move that number up or down, and every simulation draws it again from what is still uncertain.` },
          { title: 'Each simulation', body: `${sims.toLocaleString('en-US')} times, ${swiss ? 'the rounds left are paired by score without rematches and played out' : 'every game left is played out'}. ${ties}` },
        ]}
        note={swiss ? 'The pairings of the simulated rounds follow the Swiss system in outline, not the full FIDE rules.' : undefined}
      />
    </Section>
  );
}
