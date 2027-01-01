import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { LineChart } from '@/components/charts/LineChart';
import { Container } from '@/components/layout/Container';
import { Page } from '@/components/layout/Page';
import { PageHead } from '@/components/layout/PageHead';
import { Part } from '@/components/layout/Part';
import { Section } from '@/components/layout/Section';
import { CopyButton } from '@/components/ui/CopyButton';
import { Delta } from '@/components/ui/Delta';
import { Flag } from '@/components/ui/Flag';
import { IconButton } from '@/components/ui/IconButton';
import { Medal } from '@/components/ui/Medal';
import { Pips, type PipItem } from '@/components/ui/Pips';
import { Row, Rows } from '@/components/ui/Rows';
import { StatStrip } from '@/components/ui/StatStrip';
import { Tag } from '@/components/ui/Tag';
import { TextLink } from '@/components/ui/TextLink';
import { formatPct } from '@/lib/format';
import { pageMeta } from '@/lib/meta';
import { ordinal } from '@/lib/olympiad/odds';
import { WRB_EVENTS, familyName, formatPoints, playerHref, printName } from '@/lib/wrb/config';
import { RESULT_WORDS, playerView, type WrbPlayerView } from '@/lib/wrb/player';
import { KO_SEQ, champion, seqLabel } from '@/lib/wrb/progress';
import { getWrbData } from '@/lib/wrb/queries';
import type { WrbEvent, WrbPlayer } from '@/lib/wrb/types';
import { WrbPlayerGames } from './WrbPlayerGames';

/** Below this the title chance is a flat line: the points say more. */
const CHART_FROM = 0.01;
const NEIGHBORS = 5;
/** Prerendered; everyone else renders on demand, from shared caches. */
const PRERENDER = 4;

const OTHER: Record<WrbEvent, WrbEvent> = { 'rapid-open': 'blitz-open', 'rapid-women': 'blitz-women', 'blitz-open': 'rapid-open', 'blitz-women': 'rapid-women' };
const nameOf = (p: WrbPlayer) => printName(p.name, p.fed);
const count = (n: number, one: string, many = `${one}s`) => `${n === 0 ? 'no' : n} ${n === 1 ? one : many}`;

type Params = Promise<{ fideId: string }>;

export async function wrbPlayerParams(event: WrbEvent): Promise<{ fideId: string }[]> {
  const { players } = await getWrbData(event);
  const top = [...players].sort((a, b) => (a.official?.rank ?? 1e9) - (b.official?.rank ?? 1e9)).slice(0, PRERENDER);
  // Never empty: a build without one page cannot check the route.
  return top.length ? top.map(p => ({ fideId: String(p.fideId) })) : [{ fideId: '0' }];
}

export async function wrbPlayerMetadata(event: WrbEvent, params: Params): Promise<Metadata> {
  const { fideId } = await params;
  const cfg = WRB_EVENTS[event];
  const view = playerView(cfg.href, await getWrbData(event), Number(fideId));
  if (!view) return { title: `Player not found | ${cfg.title} | Pawnalyze` };
  const name = `${view.player.title ? `${view.player.title} ` : ''}${nameOf(view.player)}`;
  return pageMeta(`${name} · ${cfg.title}`, `${name} at the ${cfg.title}: ${formatPoints(view.standing.points)} points after round ${view.done}, ${ordinal(view.standing.rank)} of ${view.table.length}. Every game with replay.`, { path: playerHref(event, view.player.fideId), image: `${cfg.href}/opengraph-image` });
}

/** One player at one of the four championships: place, performance, every game with a replay. After the Olympiad's player page. */
export async function WrbPlayerPage({ event, params }: { event: WrbEvent; params: Params }) {
  const { fideId } = await params;
  const cfg = WRB_EVENTS[event];
  const data = await getWrbData(event);
  const view = playerView(cfg.href, data, Number(fideId));
  if (!view) notFound();
  const { player, standing, done, table, entries, odds, avgOpponent } = view;
  const name = nameOf(player);
  const at = table.indexOf(standing);
  const [prev, next] = [table[at - 1], table[at + 1]];
  const blitz = cfg.kind === 'blitz';
  const winnerId = blitz ? champion(data.games) : table[0].fideId;
  const over = blitz ? winnerId !== null : done === cfg.rounds;
  const medal = !blitz && over && standing.rank <= 3 ? standing.rank as 1 | 2 | 3 : null;
  const lastOdds = odds.at(-1);
  const newest = Math.max(...data.odds.map(o => o.seq));
  const chance = !over && lastOdds?.seq === newest ? lastOdds : null;

  const scores = entries.flatMap(e => (e.game && e.game.score !== null ? [e.game.score] : []));
  const [w, d, l] = [1, 0.5, 0].map(v => scores.filter(s => s === v).length);
  const tally = `${count(w, 'win')}, ${count(d, 'draw')} and ${count(l, 'loss', 'losses')}`;
  const seed = [...data.players].sort((a, b) => b.rating - a.rating).indexOf(player) + 1;

  const other = WRB_EVENTS[OTHER[event]];
  const played = (await getWrbData(OTHER[event])).players.some(p => p.fideId === player.fideId);

  const from = Math.max(0, Math.min(at - Math.floor(NEIGHBORS / 2), table.length - NEIGHBORS));
  const near = table.slice(from, from + NEIGHBORS);

  return (
    <Page kind="dashboard">
      <PageHead
        title={name}
        crumbs={[{ label: 'Simulations', href: '/simulations' }, { label: cfg.title, href: cfg.href }, { label: name }]}
        media={<Flag code={player.fed} size="hero" title={player.fed} decorative />}
        status={(player.title || player.fideId === winnerId) && <>{player.title && <Tag tone="brand">{player.title}</Tag>}{over && player.fideId === winnerId && <Tag icon="crown">World champion</Tag>}</>}
        facts={[
          <div key="event" className="flex flex-wrap items-center gap-x-3 lg:flex-col lg:items-start">
            <TextLink standalone href={cfg.href}>{cfg.title}</TextLink>
            <span className="font-normal text-ink-2">{player.fed}, rating {player.rating}, seeded {ordinal(seed)}</span>
            {played && <TextLink standalone href={playerHref(OTHER[event], player.fideId)}>{other.kind === 'rapid' ? 'Games in the Rapid' : 'Games in the Blitz'}</TextLink>}
          </div>,
        ]}
        crumbActions={
          <span className="-mr-3 flex items-center">
            <CopyButton kind="link" label="Copy link" variant="icon" />
            {prev ? <IconButton icon="chevron-left" href={playerHref(event, prev.fideId)} label={`One place up: ${nameOf(prev.player)}`} title={nameOf(prev.player)} /> : <IconButton icon="chevron-left" label="One place up" disabled />}
            {next ? <IconButton icon="chevron-right" href={playerHref(event, next.fideId)} label={`One place down: ${nameOf(next.player)}`} title={nameOf(next.player)} /> : <IconButton icon="chevron-right" label="One place down" disabled />}
          </span>
        }
      />

      <Container className="pb-section">
        <StatStrip
          columns={4}
          items={[
            {
              key: 'rank', label: blitz ? 'Place in the Swiss' : 'Place', size: 'lg',
              value: <span className="inline-flex items-center gap-3">{ordinal(standing.rank)}{medal && <Medal rank={medal} size={28} />}</span>,
              sub: `of ${table.length}, ${done === cfg.rounds ? 'final' : `after round ${done} of ${cfg.rounds}`}`,
            },
            { key: 'points', label: 'Points', size: 'lg', value: formatPoints(standing.points) || '0', sub: [[1, 'W'], [0.5, 'D'], [0, 'L']].map(([v, letter]) => `${standing.form.filter(f => f === v).length}${letter}`).join(' ') },
            {
              key: 'performance', label: 'Performance', hint: 'Performance rating, from Lichess', size: 'lg', value: player.performance ?? '–',
              delta: player.performance !== null && player.rating > 0 && <Delta value={player.performance} base={player.rating} unit="plain" />,
              sub: `vs rating ${player.rating}`,
            },
            chance
              ? { key: 'title', label: 'Title chance', size: 'lg', value: formatPct(chance.pTitle), sub: chance.seq > KO_SEQ ? `${formatPct(chance.pFinal, 0)} to reach the final` : `${formatPct(chance.pTop4, 0)} to reach the knockout` }
              : { key: 'opponents', label: 'Average opponent', size: 'lg', value: avgOpponent ?? '–', sub: `over ${count(scores.length, 'game')}` },
          ]}
        />
      </Container>

      <Section
        label="Games and progress" layout="split" ratio="7/5" rule={false}
        note={<>Results and moves from the <TextLink href={`https://lichess.org/broadcast/-/${cfg.tours[0].id}`}>Lichess broadcast</TextLink>, places and tiebreaks from <TextLink href={cfg.chessResults}>chess-results</TextLink>.</>}
      >
        <Part
          rule="always" id="games" title="Games"
          finding={scores.length > 0 && `${tally.charAt(0).toUpperCase()}${tally.slice(1)}${avgOpponent ? ` against an average of ${avgOpponent}` : ''}.`}
          actions={<FormLine view={view} />}
        >
          <WrbPlayerGames me={{ name, rating: player.rating }} entries={entries} />
        </Part>
        <div className="flex flex-col gap-12">
          <PlayerProgress view={view} name={name} />
          <Part rule="always" id="standings" title={done === cfg.rounds ? 'In the final table' : `In the table after round ${done}`}>
            <Rows label="Places around this player">
              {near.map(s => (
                <Row
                  key={s.fideId} size="sm" selected={s === standing} href={s === standing ? undefined : playerHref(event, s.fideId)} title={nameOf(s.player)} value={formatPoints(s.points) || '0'}
                  lead={<span className="flex items-center gap-3"><span className="flex w-8 type-data text-ink-3">{s.rank}</span><Flag code={s.player.fed} size="sm" decorative /></span>}
                />
              ))}
            </Rows>
            <TextLink standalone href={`${cfg.href}#standings`} className="mt-2">Full standings</TextLink>
          </Part>
        </div>
      </Section>
    </Page>
  );
}

export function FormLine({ view }: { view: WrbPlayerView }) {
  return (
    <Pips
      kind="form" size={20} ariaLabel="Results by round"
      items={view.entries.flatMap((e): PipItem[] => {
        if (!e.game) return [{ label: `${e.label}: no game`, tone: 'rest' }];
        if (e.game.score === null) return [];
        const r = RESULT_WORDS[e.game.score];
        return [{ label: `${e.label}: ${r.word.toLowerCase()} against ${e.game.oppName}`, letter: r.letter, tone: r.tone }];
      })}
    />
  );
}

/** Title chances where the player ever had one, else points next to the leader's. */
export function PlayerProgress({ view, name }: { view: WrbPlayerView; name: string }) {
  const { odds, progress } = view;
  const peak = odds.reduce<(typeof odds)[number] | null>((a, o) => (a && a.pTitle >= o.pTitle ? a : o), null);
  if (peak && peak.pTitle >= CHART_FROM && odds.length > 2) {
    return (
      <Part rule="always" id="odds" title="Title chance" finding={`Highest ${seqLabel(peak.seq).toLowerCase()}: ${formatPct(peak.pTitle, 0)}.`}>
        <LineChart
          caption="Chance to win the title, after each round" ariaLabel={`Title chance of ${name} after each round, now ${formatPct(odds[odds.length - 1].pTitle)}`}
          series={[{ id: 'title', label: name, values: odds.map(o => o.pTitle), tone: 'series-1', emphasis: 'strong', labelAt: 'none' }]}
          x={{ labels: odds.map(o => (o.seq === 0 ? 'Pre' : o.seq < KO_SEQ ? String(o.seq) : `K${o.seq - KO_SEQ}`)), titles: odds.map(o => seqLabel(o.seq)) }}
          y={{ min: 0, format: 'pct0' }} height={{ desktop: 300, phone: 260 }}
          table={{ columns: ['After', 'Title chance'], rows: odds.map(o => [seqLabel(o.seq), formatPct(o.pTitle)]) }}
        />
      </Part>
    );
  }
  if (progress.length < 2) return null;
  const best = Math.min(...progress.map(p => p.rank));
  const when = progress.map(p => p.rank).lastIndexOf(best) + 1;
  const labels = progress.map((_, i) => String(i + 1));
  const step = progress.length > 6 ? 5 : 2;
  const top = Math.ceil(progress[progress.length - 1].lead / step) * step;
  const pts = (n: number) => formatPoints(n) || '0';
  return (
    <Part rule="always" id="progress" title="Round by round" finding={`Highest place: ${ordinal(best)}, most recently after round ${when}.`}>
      <LineChart
        caption="Points after each round, and the leader’s" ariaLabel={`Points of ${name} after each round, now ${pts(progress[progress.length - 1].points)}`}
        series={[
          { id: 'me', label: familyName(view.player.name), values: progress.map(p => p.points), texts: progress.map(p => pts(p.points)), notes: progress.map(p => ordinal(p.rank)), tone: 'series-1', emphasis: 'strong' },
          { id: 'lead', label: 'Leader', values: progress.map(p => p.lead), texts: progress.map(p => pts(p.lead)), tone: 'context', emphasis: 'context' },
        ]}
        x={{ labels, titles: labels.map(r => `After round ${r}`) }} y={{ min: 0, max: top, ticks: Array.from({ length: top / step + 1 }, (_, i) => i * step), format: 'plain' }} height={{ desktop: 300, phone: 260 }}
        table={{ columns: ['Round', 'Points', 'Place', 'Leader'], rows: progress.map((p, i) => [i + 1, pts(p.points), ordinal(p.rank), pts(p.lead)]) }}
      />
    </Part>
  );
}
