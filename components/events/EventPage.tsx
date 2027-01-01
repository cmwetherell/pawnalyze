import Link from 'next/link';

import { LineChart } from '@/components/charts/LineChart';
import { Container } from '@/components/layout/Container';
import { Page } from '@/components/layout/Page';
import { PageHead } from '@/components/layout/PageHead';
import { Section } from '@/components/layout/Section';
import { Callout } from '@/components/ui/Callout';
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
import { favorites, forecastLabel, historyOf, latestForecast, progressOf, unitOf, type Progress } from '@/lib/events/progress';
import { counted, lateOpen, lineupNotes, placesOpen } from '@/lib/events/lineup';
import { eventHref, type EventData } from '@/lib/events/queries';
import type { Sibling } from '@/lib/events/siblings';
import { SIMS } from '@/lib/events/simulate';
import { LIVE_SEQ, type EventForecast, type EventRecord } from '@/lib/events/types';
import { formatPct } from '@/lib/format';
import { seriesTone } from '@/lib/theme/tones';
import { familyName, formatPoints, printName, roundLabel } from '@/lib/wrb/config';
import type { LiveRound } from '@/lib/wrb/live';
import type { WrbPlayer, WrbRound } from '@/lib/wrb/types';
import { EventFaces, EventField, EventPhotoCredits, facesOf } from './EventFaces';
import { MatchFaces } from './MatchFaces';

const CHART_LINES = 6;
const FIRST_PLACES = 20;
/** Up to this many players, everyone's face is on the page. */
const SMALL_FIELD = 20;
const nameOf = (p: WrbPlayer) => printName(p.name, p.fed);
const list = (names: string[]) => (names.length < 2 ? names.join() : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

export const formatLine = ({ kind, cycles, rounds }: Pick<EventRecord['config'], 'kind' | 'cycles' | 'rounds'>, players: number) => (kind === 'match' ? `${rounds}-game match` : kind === 'swiss' ? `${rounds}-round Swiss` : `${players}-player ${cycles === 2 ? 'double ' : ''}round-robin`);

const toLive = (r: WrbRound): LiveRound => ({ id: r.roundId, stage: r.stage, number: r.number, startsAt: r.startsAt ? Date.parse(r.startsAt) : null, ongoing: r.status === 'live', finished: r.status === 'finished' });

/** Any elite event: a round-robin or a Swiss, before, during and after it. Everything on it comes from the elite_* tables. */
export function EventPage({ record, forecasts, siblings }: EventData & { siblings: Sibling[] }) {
  const { config, players, rounds } = record;
  const href = eventHref(config.slug);
  const progress = progressOf(record);
  const { done, over, live, table, winner, tied } = progress;
  const byId = new Map(players.map(p => [p.fideId, p]));
  const latest = latestForecast(forecasts);
  const champion = winner === null ? undefined : byId.get(winner);
  const [top] = favorites(latest);
  const favorite = top && byId.get(top.fideId);
  const chance = top ? formatPct(top.pTitle, 0) : '';

  const match = config.kind === 'match';
  const places = placesOpen(record);
  const size = players.length + places;
  // One or two late vacancies do not take the odds away.
  const open = lateOpen(record) ? 0 : places;
  const { gone, void: none } = counted(record);
  const unit = unitOf(config.kind);
  const scoreOf = (s: (typeof table)[number] | undefined) => formatPoints(s?.points ?? 0) || '0';
  const status = over ? { text: 'Finished', done: true } : live ? { text: 'Live', live: true } : done > 0 ? { text: `After ${unit} ${done} of ${config.rounds}` } : { text: 'Upcoming' };
  const level = table.filter(s => s.points === table[0]?.points && !none.has(s.fideId));
  const lead = champion && match ? `${nameOf(champion)} won the match${table[0].points === table[1]?.points ? ' in a playoff' : ''}, ${scoreOf(table[0])}–${scoreOf(table[1])} after ${done} games.` : champion ? `${nameOf(champion)} won with ${formatPoints(table[0].points)} points from ${config.rounds} rounds.`
    : over ? `${list(tied.map(id => nameOf(byId.get(id) as WrbPlayer)))} finished level on ${formatPoints(table[0].points)} points.${match ? '' : ' A playoff decides.'}`
      : done > 0 ? (
        <>
          {level.length > 3 ? `${level.length} players share the lead` : `${list(level.map(s => nameOf(s.player)))} ${level.length > 1 ? 'share the lead' : 'leads'}`} with {formatPoints(level[0].points)} points from {done} {done === 1 ? unit : `${unit}s`}.
          {favorite && <> {nameOf(favorite)} is the favorite, at {chance}.</>}
        </>
      )
        : open > 0 ? `${players.length} of the ${size} players are confirmed so far. The odds come once the field is complete.`
          : favorite ? `${nameOf(favorite)} is the favorite before ${unit} 1, at ${chance}.` : undefined;
  // Nobody is a favorite before the field is complete.
  const faces = open > 0 ? [] : facesOf(latest, progress);
  const others = players.length <= SMALL_FIELD ? (over || !latest ? table : favorites(latest)).map(o => o.fideId).filter(id => !faces.includes(id)) : [];

  return (
    <Page kind="dashboard">
      <PageHead
        title={config.name} crumbs={[{ label: 'Simulations', href: '/simulations' }, { label: config.name }]}
        switcher={siblings.length > 0 ? siblings.map(s => ({ label: s.label, href: eventHref(s.slug), active: s.slug === config.slug })) : undefined}
        status={<Tag tone={status.live ? 'live' : 'neutral'} icon={status.done ? 'check' : undefined}>{status.text}</Tag>}
        lead={lead} foldLead
        facts={[
          formatLine(config, size),
          ...(config.kind === 'swiss' ? [`${players.length} players`] : []),
          ...(config.location ? [config.location] : []),
          <span key="dates"><LocalTime iso={config.startsAt} format="day" /> to <LocalTime iso={config.endsAt} format="day" /></span>,
          ...(config.timeControl ? [config.timeControl] : []),
          ...(config.tourId ? [<TextLink key="lichess" tap href={`https://lichess.org/broadcast/-/${config.tourId}`}>Lichess broadcast</TextLink>] : []),
          ...(config.website ? [<TextLink key="site" tap href={config.website}>Official site</TextLink>] : []),
        ]}
      />
      <LineupNotes record={record} open={places - open} />
      {match && <Section id="match" label="The match" layout="plain" rule={false}><MatchFaces record={record} progress={progress} forecast={latest} variant="hero" /></Section>}
      {!match && faces.length > 2 && (
        <Section id="contenders" rule={false} title={over ? 'The final table' : 'The favorites'} finding={over || !latest ? undefined : `Chance to win the event. ${forecastLabel(latest.seq, done, config.kind)}.`}>
          <EventFaces record={record} progress={progress} forecast={latest} />
        </Section>
      )}
      {others.length > 0 && (
        <Section id="field" rule={false} title={open > 0 ? 'Confirmed players' : over ? 'The rest of the field' : 'Up against them'} finding={open > 0 ? `${open} more to be announced.` : undefined}>
          <EventField record={record} progress={progress} forecast={latest} ids={others} />
        </Section>
      )}
      {config.tourId && rounds.length > 0 && record.games.length > 0 && <BlitzLive base={href} tours={[config.tourId]} initial={rounds.map(toLive)} over={over} unit={unit} />}
      {latest && !over && !match && <Odds record={record} forecast={latest} progress={progress} byId={byId} />}
      <History record={record} forecasts={historyOf(forecasts)} progress={progress} byId={byId} />
      {match && done > 0 && <MatchGames record={record} byId={byId} />}
      {done > 0 && !match && (
        <Section
          id="standings" title={over ? 'Final standings' : `Standings after round ${done}`} layout="wide"
          finding={config.spots ? `The first ${config.spots.n} win ${config.spots.label}.` : undefined}
          note={`Results from Lichess. Players level on points are in the order of ${config.kind === 'swiss' ? 'Lichess’s table' : 'their Sonneborn-Berger score'}, which can differ from the official one.`}
        >
          <StandingsTable base={href} rows={table} label="Standings" first={FIRST_PLACES} medals={over && winner !== null} qualify={config.spots?.n} tiebreak={config.kind === 'swiss' ? 'Buchholz' : 'S-B'} out={gone} uncounted={none} />
        </Section>
      )}
      <Schedule rounds={over ? [] : rounds} unit={unit} />
      <Method record={record} sims={latest?.sims ?? SIMS[config.kind]} />
      <EventPhotoCredits record={record} ids={[...faces, ...others]} />
    </Page>
  );
}

interface PartProps { record: EventRecord; progress: Progress; byId: Map<number, WrbPlayer> }

/** Who left and who came in, with the day the site saw it. */
function LineupNotes({ record, open }: { record: EventRecord; open: number }) {
  const notes = lineupNotes(record);
  if (notes.length === 0) return null;
  const base = eventHref(record.config.slug);
  return (
    <Container className="mb-8">
      <Callout role="note">
        {notes.map(n => (
          <p key={`${n.at}${n.outs.join()}`} className="type-small">
            <span className="text-ink-2"><LocalTime iso={n.at} format="day" />: </span>{n.text}
            {n.ins.map(p => <span key={p.fideId}> <TextLink href={`${base}/players/${p.fideId}`}>See {p.name}</TextLink></span>)}
          </p>
        ))}
        {open > 0 && <p className="type-small text-ink-2">Until {open > 1 ? 'the replacements are' : 'a replacement is'} named, the odds count a player of the field’s average rating in {open > 1 ? 'each empty place' : 'the empty place'}.</p>}
      </Callout>
    </Container>
  );
}

function Odds({ record: { config }, forecast, progress: { done, table }, byId }: PartProps & { forecast: EventForecast }) {
  const rows = config.kind === 'swiss' ? forecast.odds.slice(0, FIRST_PLACES) : forecast.odds;
  const [first, second] = favorites(forecast);
  const [a, b] = [first, second].map(o => o && byId.get(o.fideId));
  const place = new Map(table.map(s => [s.fideId, s]));
  const href = eventHref(config.slug);
  return (
    <Section
      id="odds" title="Who wins"
      finding={a && (
        <>
          <strong className="font-medium text-ink">{nameOf(a)} wins {formatPct(first.pTitle, 0)} of the simulations</strong>
          {b && <>, {nameOf(b)} {formatPct(second.pTitle, 0)}</>}. {forecastLabel(forecast.seq, done, config.kind)}, {forecast.sims.toLocaleString('en-US')} simulations.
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
            if (!p && o.fideId > 0) return null;
            if (!p) return (
              <Tr key={o.fideId}>
                <Td header muted>To be announced</Td>
                <Td align="right" priority={2} muted>–</Td>
                <Td align="right" priority={2}>{o.points.toFixed(1)}</Td>
                <Td align="right">{formatPct(o.pTop, 0)}</Td>
                <Td align="right" className="font-medium">{formatPct(o.pTitle)}</Td>
                <Td priority={3}><Meter value={o.pTitle} max={Math.max(0.5, rows[0].pTitle)} /></Td>
              </Tr>
            );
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

function History({ record: { config }, forecasts, progress: { done, winner }, byId }: PartProps & { forecasts: EventForecast[] }) {
  if (forecasts.length < 3) return null;
  const value = (f: EventForecast, id: number) => f.odds.find(o => o.fideId === id)?.pTitle ?? 0;
  const last = forecasts[forecasts.length - 1];
  const ids = [...new Set(forecasts.flatMap(f => favorites(f).map(o => o.fideId)))];
  const peak = new Map(ids.map(id => [id, Math.max(...forecasts.map(f => value(f, id)))]));
  // The likeliest now, then those who once were.
  const shown = ids.sort((a, b) => value(last, b) - value(last, a) || (peak.get(b) as number) - (peak.get(a) as number)).slice(0, CHART_LINES);
  const top = byId.get(shown[0]);
  if (!top) return null;
  const label = (f: EventForecast) => forecastLabel(f.seq, done, config.kind);
  return (
    <Section id="history" title="How the odds moved" finding={`${nameOf(top)} went from ${formatPct(value(forecasts[0], shown[0]), 0)} before ${unitOf(config.kind)} 1 to ${formatPct(value(last, shown[0]), 0)}.`}>
      <LineChart
        caption={`Chance to win, after each ${unitOf(config.kind)}`} ariaLabel={`Chance to win after each ${unitOf(config.kind)}. ${nameOf(top)} is now at ${formatPct(value(last, shown[0]))}.`}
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

/** Every game of a match, with a way to the board. */
function MatchGames({ record: { config, games }, byId }: { record: EventRecord; byId: Map<number, WrbPlayer> }) {
  const short = (id: number | null) => familyName(byId.get(id ?? 0)?.name ?? '');
  return (
    <Section id="games" title="Game by game" finding="Pick one to replay it on the board.">
      <Rows label="Games of the match" className="sm:grid sm:grid-cols-2 sm:gap-x-12">
        {games.filter(g => g.result).map(g => (
          <Row key={g.gameId} size="sm" href={`${eventHref(config.slug)}?round=${g.number}#live`} lead={<span className="type-data text-ink-3">{g.number}</span>} title={`${short(g.whiteId)} – ${short(g.blackId)}`} value={g.result?.replace('-', '–').replaceAll('1/2', '½')} />
        ))}
      </Rows>
    </Section>
  );
}

function Schedule({ rounds, unit }: { rounds: WrbRound[]; unit: 'round' | 'game' }) {
  const left = rounds.filter(r => r.status !== 'finished' && r.startsAt);
  if (left.length === 0) return null;
  return (
    <Section id="schedule" title="Still to play" finding="Times are your own.">
      <Rows label="Rounds to come" className="sm:grid sm:grid-cols-2 sm:gap-x-12">
        {left.map(r => <Row key={r.roundId} size="sm" title={roundLabel(r.stage, r.number, unit)} value={<LocalTime iso={r.startsAt as string} />} />)}
      </Rows>
    </Section>
  );
}

function Method({ record: { config }, sims }: { record: EventRecord; sims: number }) {
  const model = eventModel(config);
  const swiss = config.kind === 'swiss';
  const ties = config.kind === 'match' ? 'It stops once a player has more than half the points. If the games end level, a playoff is assumed, where the stronger one has a small edge.' : config.playoff ? 'Players level for first meet in a playoff, where the stronger one has a small edge.' : `Players level on points are ranked by ${swiss ? 'Buchholz' : 'Sonneborn-Berger'}.`;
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
