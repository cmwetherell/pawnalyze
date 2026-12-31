import { Portrait } from '@/components/chess/FaceOff';
import { Container } from '@/components/layout/Container';
import { Page } from '@/components/layout/Page';
import { PageHead } from '@/components/layout/PageHead';
import { Part } from '@/components/layout/Part';
import { Section } from '@/components/layout/Section';
import { Callout } from '@/components/ui/Callout';
import { CopyButton } from '@/components/ui/CopyButton';
import { Delta } from '@/components/ui/Delta';
import { Flag } from '@/components/ui/Flag';
import { IconButton } from '@/components/ui/IconButton';
import { LocalTime } from '@/components/ui/LocalTime';
import { Row, Rows } from '@/components/ui/Rows';
import { StatStrip } from '@/components/ui/StatStrip';
import { Tag } from '@/components/ui/Tag';
import { TextLink } from '@/components/ui/TextLink';
import { WrbPlayerGames } from '@/components/wrb/WrbPlayerGames';
import { FormLine, PlayerProgress } from '@/components/wrb/WrbPlayerPage';
import { counted, formerPlayer, lateOpen, lineupNotes, placesOpen } from '@/lib/events/lineup';
import { latestForecast, progressOf, tableOf, unitOf } from '@/lib/events/progress';
import { asWrbData, eventHref, type EventData } from '@/lib/events/queries';
import { LIVE_SEQ } from '@/lib/events/types';
import { formatPct } from '@/lib/format';
import { ordinal } from '@/lib/olympiad/odds';
import { formatPoints, printName } from '@/lib/wrb/config';
import { playerView } from '@/lib/wrb/player';
import type { WrbPlayer } from '@/lib/wrb/types';
import { EventPhotoCredits, photoOf } from './EventFaces';

const NEIGHBORS = 5;
const nameOf = (p: WrbPlayer) => printName(p.name, p.fed);

/** One player at an elite event: place, chances, every game with a replay. */
export function EventPlayerPage({ data, fideId }: { data: EventData; fideId: number }) {
  const { record, forecasts } = data;
  const { config } = record;
  const href = eventHref(config.slug);
  const { done, over, winner, table } = progressOf(record);
  const wrb = asWrbData(data);
  // The forecast of a half-played round is told in the figures; the chart shows whole rounds.
  const view = playerView(href, { ...wrb, odds: wrb.odds.filter(o => o.seq !== LIVE_SEQ) }, fideId, through => (through === done ? table : tableOf(record, through)));
  if (!view) return null;
  const { player, standing, entries, avgOpponent } = view;
  const photo = photoOf(record, fideId);
  const name = nameOf(player);
  const at = table.findIndex(s => s.fideId === fideId);
  const [prev, next] = [table[at - 1], table[at + 1]];
  const scores = entries.flatMap(e => (e.game && e.game.score !== null ? [e.game.score] : []));
  const seed = [...record.players].sort((a, b) => b.rating - a.rating).findIndex(p => p.fideId === fideId) + 1;
  // A seed means something once everyone is known.
  const open = lateOpen(record) ? 0 : placesOpen(record);
  const { gone, void: none } = counted(record);
  const notes = lineupNotes(record).filter(n => n.outs.includes(fideId) || n.ins.some(p => p.fideId === fideId));
  const now = over ? undefined : latestForecast(forecasts)?.odds.find(o => o.fideId === fideId);
  const from = Math.max(0, Math.min(at - Math.floor(NEIGHBORS / 2), table.length - NEIGHBORS));

  return (
    <Page kind="dashboard">
      <PageHead
        title={name} crumbs={[{ label: 'Simulations', href: '/simulations' }, { label: config.name, href }, { label: name }]}
        media={photo ? <Portrait src={photo.src} alt={photo.alt} cutout={photo.cutout ?? false} field="bg-p1-field" priority sizes="160px" className="w-32 shrink-0 md:w-40" /> : <Flag code={player.fed} size="hero" title={player.fed} decorative />}
        status={(player.title || fideId === winner || gone.has(fideId)) && <>{player.title && <Tag tone="brand">{player.title}</Tag>}{fideId === winner && <Tag icon="crown">Winner</Tag>}{gone.has(fideId) && <Tag>Left the event</Tag>}</>}
        facts={[
          <div key="event" className="flex flex-wrap items-center gap-x-3 lg:flex-col lg:items-start">
            <TextLink standalone href={href}>{config.name}</TextLink>
            <span className="inline-flex items-center gap-2 font-normal text-ink-2"><Flag code={player.fed} size="xs" decorative />{player.fed}, rating {player.rating}{open > 0 ? '' : `, seeded ${ordinal(seed)}`}</span>
          </div>,
        ]}
        crumbActions={
          <span className="-mr-3 flex items-center">
            <CopyButton kind="link" label="Copy link" variant="icon" />
            {prev ? <IconButton icon="chevron-left" href={`${href}/players/${prev.fideId}`} label={`One place up: ${nameOf(prev.player)}`} title={nameOf(prev.player)} /> : <IconButton icon="chevron-left" label="One place up" disabled />}
            {next ? <IconButton icon="chevron-right" href={`${href}/players/${next.fideId}`} label={`One place down: ${nameOf(next.player)}`} title={nameOf(next.player)} /> : <IconButton icon="chevron-right" label="One place down" disabled />}
          </span>
        }
      />
      <Container className="pb-section">
        {notes.length > 0 && <Callout role="note" className="mb-6">{notes.map(n => <p key={n.at + n.text} className="type-small"><span className="text-ink-2"><LocalTime iso={n.at} format="day" />: </span>{n.text}</p>)}</Callout>}
        <StatStrip
          columns={4}
          items={[
            none.has(fideId) ? { key: 'rank', label: 'Place', size: 'lg', value: '–', sub: 'the results do not count' }
              : done > 0
              ? { key: 'rank', label: 'Place', size: 'lg', value: ordinal(standing.rank), sub: `of ${table.length}, ${over ? 'final' : `after ${unitOf(config.kind)} ${done} of ${config.rounds}`}` }
              : open > 0 ? { key: 'rank', label: 'Rating', size: 'lg', value: player.rating, sub: `${open} players to be announced` }
              : { key: 'rank', label: 'Seed', size: 'lg', value: ordinal(seed), sub: `of ${table.length}` },
            { key: 'points', label: 'Points', size: 'lg', value: formatPoints(standing.points) || '0', sub: [[1, 'W'], [0.5, 'D'], [0, 'L']].map(([v, l]) => `${scores.filter(s => s === v).length}${l}`).join(' ') },
            {
              key: 'performance', label: 'Performance', hint: 'Performance rating, from Lichess', size: 'lg', value: player.performance ?? '–',
              delta: player.performance !== null && player.rating > 0 && <Delta value={player.performance} base={player.rating} unit="plain" />, sub: `vs rating ${player.rating}`,
            },
            now
              ? { key: 'title', label: 'Wins it', size: 'lg', value: formatPct(now.pTitle), sub: config.kind === 'match' ? 'the match' : `${formatPct(now.pTop, 0)} to finish in the top ${config.spots?.n ?? 3}` }
              : { key: 'opponents', label: 'Average opponent', size: 'lg', value: avgOpponent ?? '–', sub: `over ${scores.length} ${scores.length === 1 ? 'game' : 'games'}` },
          ]}
        />
      </Container>
      <Section
        label="Games and progress" layout="split" ratio="7/5" rule={false}
        note={config.tourId ? <>Results and moves from the <TextLink href={`https://lichess.org/broadcast/-/${config.tourId}`}>Lichess broadcast</TextLink>.</> : undefined}
      >
        <Part rule="always" id="games" title="Games" finding={entries.length === 0 ? 'The games appear here once the event has begun.' : avgOpponent ? `Against an average of ${avgOpponent}.` : undefined} actions={scores.length > 0 ? <FormLine view={view} /> : undefined}>
          {entries.length > 0 && <WrbPlayerGames me={{ name, rating: player.rating }} entries={entries} />}
        </Part>
        <div className="flex flex-col gap-12">
          <PlayerProgress view={view} name={name} />
          <Part rule="always" id="standings" title={over ? 'In the final table' : done > 0 ? `In the table after ${unitOf(config.kind)} ${done}` : 'In the field'}>
            <Rows label="Places around this player">
              {table.slice(from, from + NEIGHBORS).map(s => (
                <Row
                  key={s.fideId} size="sm" selected={s.fideId === fideId} href={s.fideId === fideId ? undefined : `${href}/players/${s.fideId}`} title={nameOf(s.player)} value={done > 0 ? formatPoints(s.points) || '0' : s.player.rating}
                  lead={<span className="flex items-center gap-3"><span className="flex w-8 type-data text-ink-3">{none.has(s.fideId) ? '–' : s.rank}</span><Flag code={s.player.fed} size="sm" decorative /></span>}
                />
              ))}
            </Rows>
            <TextLink standalone href={`${href}#${config.kind === 'match' ? '' : done > 0 ? 'standings' : open > 0 ? 'field' : 'odds'}`} className="mt-2">{config.kind === 'match' ? 'The match' : done > 0 ? 'Full standings' : open > 0 ? 'The event' : 'All the odds'}</TextLink>
          </Part>
        </div>
      </Section>
      <EventPhotoCredits record={record} ids={[fideId]} />
    </Page>
  );
}

/** Someone who was in the lineup and left before round 1: the page stays, and says who plays instead. */
export function FormerPlayerPage({ data: { record }, fideId }: { data: EventData; fideId: number }) {
  const { config } = record;
  const change = formerPlayer(record, fideId);
  if (!change) return null;
  const { out } = change;
  const href = eventHref(config.slug);
  const name = printName(out.name, out.fed);
  const photo = photoOf(record, fideId);
  const note = lineupNotes(record).find(n => n.outs.includes(fideId));
  return (
    <Page kind="dashboard">
      <PageHead
        title={name} crumbs={[{ label: 'Simulations', href: '/simulations' }, { label: config.name, href }, { label: name }]}
        media={photo ? <Portrait src={photo.src} alt={photo.alt} cutout={photo.cutout ?? false} field="bg-p1-field" priority sizes="160px" className="w-32 shrink-0 md:w-40" /> : <Flag code={out.fed} size="hero" title={out.fed} decorative />}
        status={<>{out.title && <Tag tone="brand">{out.title}</Tag>}<Tag>Not playing</Tag></>}
        lead={`${name} was in the lineup of the ${config.name} and does not take part.`}
        facts={[<span key="player" className="inline-flex items-center gap-2"><Flag code={out.fed} size="xs" decorative />{out.fed}, rating {out.rating}</span>]}
      />
      <Container className="pb-section">
        {note && <Callout role="note" className="mb-6"><p><span className="text-ink-2"><LocalTime iso={note.at} format="day" />: </span>{note.text}</p></Callout>}
        <Rows label="Go on to">
          {note?.ins.map(p => <Row key={p.fideId} size="sm" href={`${href}/players/${p.fideId}`} title={p.name} meta="In the lineup now" />)}
          <Row size="sm" href={href} title={config.name} meta="Lineup, odds and games" />
        </Rows>
      </Container>
      <EventPhotoCredits record={record} ids={[fideId]} />
    </Page>
  );
}
