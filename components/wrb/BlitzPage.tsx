import { LineChart } from '@/components/charts/LineChart';
import { PortraitRow } from '@/components/chess/PortraitRow';
import { Page } from '@/components/layout/Page';
import { Part } from '@/components/layout/Part';
import { Section } from '@/components/layout/Section';
import { EmptyState } from '@/components/ui/EmptyState';
import { Explainer } from '@/components/ui/Explainer';
import { Flag } from '@/components/ui/Flag';
import { LocalTime } from '@/components/ui/LocalTime';
import { Meter } from '@/components/ui/Meter';
import { Row, Rows } from '@/components/ui/Rows';
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';
import { TextLink } from '@/components/ui/TextLink';
import { formatPct } from '@/lib/format';
import { seriesTone } from '@/lib/theme/tones';
import { KNOCKOUT_SIZE, WRB_EVENTS, familyName, formatPoints, printName, roundLabel } from '@/lib/wrb/config';
import { roundKey, type LiveRound } from '@/lib/wrb/live';
import { modelFor } from '@/lib/wrb/model';
import { WRB_PHOTOS } from '@/lib/wrb/photos';
import { KO_SEQ, champion, lastCompleteRound, seqLabel } from '@/lib/wrb/progress';
import { getWrbData } from '@/lib/wrb/queries';
import { knockoutMatches, standings, type KnockoutMatch, type Standing } from '@/lib/wrb/standings';
import { N_SIMS } from '@/lib/wrb/sync';
import type { OddsPoint, WrbEvent, WrbPlayer, WrbRound } from '@/lib/wrb/types';
import { BlitzLive } from './BlitzLive';
import { KnockoutMatchRow } from './KnockoutMatchRow';
import { StandingsTable } from './StandingsTable';
import { WrbHead } from './WrbHead';
import { WrbPhotoCredits, WrbPhotoLine } from './WrbPhotoCredits';

const TOP_ODDS = 12;
const CHART_LINES = 6;

/** One entry per round: Lichess splits the open section over two broadcasts, and the top boards come first in the config. */
function uniqueRounds(rounds: WrbRound[]): WrbRound[] {
  const rank = { swiss: 0, semi: 1, final: 2 };
  const seen = new Set<string>();
  return [...rounds].sort((a, b) => rank[a.stage] - rank[b.stage] || a.number - b.number).filter(r => {
    const k = roundKey(r);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

const toLive = (r: WrbRound): LiveRound => ({
  id: r.roundId, stage: r.stage, number: r.number, startsAt: r.startsAt ? Date.parse(r.startsAt) : null, ongoing: r.status === 'live', finished: r.status === 'finished',
});

export async function BlitzPage({ event }: { event: WrbEvent }) {
  const cfg = WRB_EVENTS[event];
  const model = modelFor(cfg.section);
  const { players, rounds, games, odds } = await getWrbData(event);
  const byId = new Map(players.map(p => [p.fideId, p]));
  const done = lastCompleteRound(rounds, games);
  const table = standings(players, games, done);
  const matches = knockoutMatches(games);
  const winnerId = champion(games);
  const winner = winnerId === null ? undefined : byId.get(winnerId);
  const swissOver = done === cfg.rounds;
  const live = rounds.some(r => r.status === 'live');
  const name = (p: WrbPlayer) => printName(p.name, p.fed);

  const lastSeq = odds.length ? Math.max(...odds.map(o => o.seq)) : null;
  const now = odds.filter(o => o.seq === lastSeq).sort((a, b) => b.pTitle - a.pTitle || b.pTop4 - a.pTop4);
  const favorite = now[0] && byId.get(now[0].fideId);
  const leader = table[0];

  const status = winner ? { text: 'Finished', done: true }
    : live ? { text: 'Live', live: true }
      : swissOver ? { text: 'Knockout' }
        : done > 0 ? { text: `After round ${done} of ${cfg.rounds}` } : { text: 'Results loading' };
  const lead = winner ? `${name(winner)} is the world blitz champion.`
    : leader && done > 0 ? (
      <>
        {name(leader.player)} {table[1]?.points === leader.points ? 'is in front on tiebreak' : 'leads'} with {formatPoints(leader.points)} points from {done} rounds.
        {favorite && <> The title favorite is {favorite.fideId === leader.fideId ? 'the leader too' : name(favorite)}, at {formatPct(now[0].pTitle, 0)}.</>}
      </>
    ) : undefined;

  // The four likeliest to win; after the final the champion, the runner-up and the beaten semifinalists.
  const ko = [...matches].sort((a, b) => (a.stage === 'final' ? 0 : 1) - (b.stage === 'final' ? 0 : 1)).flatMap(m => m.players);
  const faces = winnerId !== null ? [...new Set([winnerId, ...ko])].slice(0, KNOCKOUT_SIZE) : now.slice(0, KNOCKOUT_SIZE).map(o => o.fideId);

  // The broadcasts to follow in the browser: top boards of the Swiss, and the knockout.
  const tours = [cfg.tours.find(t => t.stage === 'swiss'), cfg.tours.find(t => t.stage === 'knockout')].flatMap(t => (t ? [t.id] : []));

  return (
    <Page kind="dashboard">
      <WrbHead event={event} status={status} lead={lead} facts={[`${cfg.rounds}-round Swiss, then a four-player knockout`, ...(players.length ? [`${players.length} players`] : [])]} />
      <Contenders ids={faces} odds={now} seq={lastSeq} table={table} byId={byId} winnerId={winnerId} />
      <BlitzLive tours={tours} initial={liveRounds(rounds, games)} over={winner !== undefined} />
      {now.length > 0 && !winner && <TitleOdds odds={now} seq={lastSeq as number} byId={byId} table={table} />}
      {lastSeq !== null && <OddsHistory odds={odds} byId={byId} winnerId={winnerId} />}
      {table.length > 0 && done > 0 && <Knockout matches={matches} table={table} byId={byId} swissOver={swissOver} done={done} odds={now} />}
      {table.length > 0 && done > 0 ? (
        <Section
          id="standings" title={swissOver ? 'Final table of the Swiss' : `Standings after round ${done}`} layout="wide"
          finding={swissOver ? `The first ${KNOCKOUT_SIZE} went on to the knockout; ties are broken by Buchholz Cut 1.` : `The first ${KNOCKOUT_SIZE} after round ${cfg.rounds} play the knockout; ties are broken by Buchholz Cut 1.`}
          note={<>Ranks and tiebreaks from <TextLink href={cfg.chessResults}>chess-results</TextLink>; results from Lichess until it publishes a round. Performance is Lichess&rsquo;s, and can be a round ahead.</>}
        >
          <StandingsTable rows={table} label="Standings" first={20} qualify={KNOCKOUT_SIZE} />
        </Section>
      ) : (
        <Section id="standings" title="Standings" layout="plain"><EmptyState level={3} title="The results are being loaded" body="The first read of the tables takes a few minutes. The boards above are already live." /></Section>
      )}
      {!winner && <Schedule rounds={uniqueRounds(rounds)} />}
      <Section id="method" title="How the odds are made" layout="plain">
        <Explainer
          columns={3}
          items={[
            { title: 'Each game', body: `Win, draw and loss chances come from the Elo gap, with ${model.whiteEdge} points for White and ${Math.round(model.drawRate * 100)}% draws between equals, fewer as the gap grows.` },
            { title: 'Each player', body: 'A player starts at the FIDE blitz rating. The games of this championship move that number up or down, and every simulation draws it again from what is still uncertain.' },
            { title: 'Each simulation', body: `${N_SIMS.toLocaleString('en-US')} times, the rounds left are paired by score without rematches and played out, ties are broken by Buchholz, and the first four play the knockout.` },
          ]}
          note={<>The pairings of the simulated rounds follow the Swiss system in outline, not the full FIDE rules. Odds for rounds played before this page opened on Dec 30 were computed afterwards, from only the results known at that point. Live boards, clocks and results: <TextLink href={`https://lichess.org/broadcast/-/${tours[0]}`}>Lichess broadcast</TextLink>.</>}
        />
      </Section>
      <WrbPhotoCredits ids={faces} />
    </Page>
  );
}

interface ContendersProps { ids: number[]; odds: OddsPoint[]; seq: number | null; table: Standing[]; byId: Map<number, WrbPlayer>; winnerId: number | null }

/** The faces of the fight for the title. Colors follow the chart of the odds. */
function Contenders({ ids, odds, seq, table, byId, winnerId }: ContendersProps) {
  if (ids.length < 3 || seq === null) return null;
  const chance = new Map(odds.map(o => [o.fideId, o.pTitle]));
  const place = new Map(table.map(s => [s.fideId, s]));
  return (
    <Section
      id="contenders" rule={false} title={winnerId !== null ? 'The final four' : ids.length === KNOCKOUT_SIZE ? 'The four favorites' : 'The favorites'}
      finding={winnerId !== null ? undefined : `Chance to win the title. ${seqLabel(seq)}.`}
    >
      <PortraitRow
        label={winnerId !== null ? 'The final four' : 'Title favorites'} credit={<WrbPhotoLine ids={ids} />}
        places={ids.flatMap((id, i) => {
          const p = byId.get(id);
          const s = place.get(id);
          return p ? [{
            key: id, name: printName(p.name, p.fed), flag: p.fed, tone: seriesTone(i), portrait: WRB_PHOTOS[id], champion: id === winnerId,
            stats: [
              ...(winnerId === null ? [{ label: 'Title', value: formatPct(chance.get(id) ?? 0, 0) }] : []),
              ...(s ? [{ label: winnerId === null ? 'Points' : 'Points in the Swiss', value: formatPoints(s.points) }] : []),
            ],
          }] : [];
        })}
      />
    </Section>
  );
}

/** Rounds of the broadcasts the browser follows. */
function liveRounds(rounds: WrbRound[], games: { roundId: string; whiteId: number | null }[]): LiveRound[] {
  // Of the two broadcasts of one round, the top boards are the one with fewer games; before any are stored it does not matter.
  const size = new Map<string, number>();
  for (const g of games) size.set(g.roundId, (size.get(g.roundId) ?? 0) + 1);
  return uniqueRounds([...rounds].sort((a, b) => (size.get(a.roundId) ?? 1e9) - (size.get(b.roundId) ?? 1e9))).map(toLive);
}

function TitleOdds({ odds, seq, byId, table }: { odds: OddsPoint[]; seq: number; byId: Map<number, WrbPlayer>; table: Standing[] }) {
  const rows = odds.filter(o => o.pTop4 > 0).slice(0, TOP_ODDS);
  const place = new Map(table.map(s => [s.fideId, s]));
  const [a, b] = rows.map(o => byId.get(o.fideId));
  const ko = seq > KO_SEQ;
  const knockout = ko || rows.length <= KNOCKOUT_SIZE;
  return (
    <Section
      id="odds" title="Who wins the title"
      finding={a && (
        <>
          <strong className="font-medium text-ink">{printName(a.name, a.fed)} wins {formatPct(rows[0].pTitle, 0)} of the simulations</strong>
          {b && <>, {printName(b.name, b.fed)} {formatPct(rows[1].pTitle, 0)}</>}. {seqLabel(seq)}, {N_SIMS.toLocaleString('en-US')} simulations.
        </>
      )}
      note="Updated after every round, and after every game of the knockout."
    >
      <Table label="Chances of the title">
        <THead>
          <Tr>
            <Th>Player</Th>
            <Th align="right" priority={2}>Points</Th>
            {!knockout && <Th align="right">Top four</Th>}
            <Th align="right" priority={2}>Final</Th>
            <Th align="right" width={90}>Title</Th>
            <Th priority={3} width="28%"><span className="sr-only">Title chance as a bar</span></Th>
          </Tr>
        </THead>
        <TBody>
          {rows.map(o => {
            const p = byId.get(o.fideId);
            const s = place.get(o.fideId);
            if (!p) return null;
            return (
              <Tr key={o.fideId}>
                <Td header lead={<Flag code={p.fed} decorative />} meta={s && !ko ? `${s.rank}.` : undefined}>{printName(p.name, p.fed)}</Td>
                <Td align="right" priority={2}>{s ? formatPoints(s.points) : '–'}</Td>
                {!knockout && <Td align="right">{formatPct(o.pTop4, 0)}</Td>}
                <Td align="right" priority={2}>{formatPct(o.pFinal, 0)}</Td>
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

function OddsHistory({ odds, byId, winnerId }: { odds: OddsPoint[]; byId: Map<number, WrbPlayer>; winnerId: number | null }) {
  const seqs = [...new Set(odds.map(o => o.seq))].sort((a, b) => a - b);
  if (seqs.length < 3) return null;
  const at = new Map(odds.map(o => [`${o.seq}:${o.fideId}`, o.pTitle]));
  const last = seqs[seqs.length - 1];
  const value = (seq: number, id: number) => at.get(`${seq}:${id}`) ?? 0;
  const ids = [...new Set(odds.map(o => o.fideId))];
  const peak = (id: number) => Math.max(...seqs.map(s => value(s, id)));
  // The likeliest now, then whoever was once a favorite.
  const shown = ids.sort((a, b) => value(last, b) - value(last, a) || peak(b) - peak(a)).slice(0, CHART_LINES - 1);
  const once = ids.filter(id => !shown.includes(id)).sort((a, b) => peak(b) - peak(a))[0];
  if (once !== undefined && peak(once) > 0.1) shown.push(once);
  const labels = seqs.map(s => (s === 0 ? 'Pre' : s < KO_SEQ ? String(s) : `K${s - KO_SEQ}`));
  const top = byId.get(shown[0]);
  if (!top) return null;
  return (
    <Section id="history" title="How the odds moved" finding={`${printName(top.name, top.fed)} went from ${formatPct(value(seqs[0], shown[0]), 0)} ${seqs[0] === 0 ? 'before round 1' : `after round ${seqs[0]}`} to ${formatPct(value(last, shown[0]), 0)}.`}>
      <LineChart
        caption="Chance to win the title, after each round"
        ariaLabel={`Title chances after each round. ${printName(top.name, top.fed)} is now at ${formatPct(value(last, shown[0]))}.`}
        series={shown.flatMap((id, i) => {
          const p = byId.get(id);
          return p ? [{ id: String(id), label: familyName(p.name), values: seqs.map(s => value(s, id)), tone: seriesTone(i), emphasis: winnerId === id ? 'strong' as const : 'normal' as const }] : [];
        })}
        x={{ labels, titles: seqs.map(seqLabel) }}
        y={{ min: 0, format: 'pct0' }}
        height={{ desktop: 360, phone: 280 }}
        table={{ columns: ['After', ...shown.map(id => familyName(byId.get(id)?.name ?? ''))], rows: seqs.map(s => [seqLabel(s), ...shown.map(id => formatPct(value(s, id)))]) }}
      />
    </Section>
  );
}

function Knockout({ matches, table, byId, swissOver, done, odds }: { matches: KnockoutMatch[]; table: Standing[]; byId: Map<number, WrbPlayer>; swissOver: boolean; done: number; odds: OddsPoint[] }) {
  const semis = matches.filter(m => m.stage === 'semi');
  const final = matches.find(m => m.stage === 'final');
  const pFinal = new Map(odds.map(o => [o.fideId, o.pFinal]));
  const pTitle = new Map(odds.map(o => [o.fideId, o.pTitle]));
  const four = table.slice(0, KNOCKOUT_SIZE).map(s => s.player);
  const drawn = semis.length > 0;
  const pairs = (m: KnockoutMatch) => m.players.map(id => byId.get(id)) as [WrbPlayer | undefined, WrbPlayer | undefined];
  const note = (m: KnockoutMatch) => {
    const n = m.games.filter(g => g.result).length;
    const w = m.winner !== null ? byId.get(m.winner) : undefined;
    return w ? `${familyName(w.name)} won${m.games.some(g => g.number > 4) ? ' in sudden death' : ''}` : `${n} of 4 games played`;
  };
  const champ = final?.winner ? byId.get(final.winner) : undefined;
  const chances = (p: [WrbPlayer, WrbPlayer], from: Map<number, number>): [number, number] | undefined => {
    const v = p.map(x => from.get(x.fideId)) as [number | undefined, number | undefined];
    return v[0] !== undefined && v[1] !== undefined ? [v[0], v[1]] : undefined;
  };
  return (
    <Section
      id="knockout" layout="split" title="The knockout"
      finding={champ ? `${printName(champ.name, champ.fed)} won the final and is world blitz champion.`
        : drawn ? 'Matches of four games. Level after four, one sudden-death game decides, where a draw is enough for Black.'
          : swissOver ? 'The four are known. First plays fourth, second plays third.'
            : `If the Swiss had ended after round ${done}: first plays fourth, second plays third.`}
    >
      <Part title="Semifinals" level={3}>
        {drawn
          ? semis.map(m => { const p = pairs(m); return p[0] && p[1] && <KnockoutMatchRow key={m.players.join()} players={[p[0], p[1]]} score={m.score} winner={m.winner} chances={chances([p[0], p[1]], pFinal)} chanceOf="to reach the final" status={note(m)} />; })
          : four.length === KNOCKOUT_SIZE && [[0, 3], [1, 2]].map(([i, j]) => <KnockoutMatchRow key={i} players={[four[i], four[j]]} score={null} winner={null} status={swissOver ? undefined : 'as it stands'} />)}
      </Part>
      <Part title="Final" level={3}>
        {(() => {
          const p = final && pairs(final);
          return final && p?.[0] && p[1]
            ? <KnockoutMatchRow players={[p[0], p[1]]} score={final.score} winner={final.winner} chances={chances([p[0], p[1]], pTitle)} chanceOf="to win the title" status={note(final)} />
            : <p className="type-body text-ink-2">The two winners play four games for the title.</p>;
        })()}
      </Part>
    </Section>
  );
}

function Schedule({ rounds }: { rounds: WrbRound[] }) {
  const left = rounds.filter(r => r.status !== 'finished' && r.startsAt);
  if (left.length === 0) return null;
  return (
    <Section id="schedule" title="Still to play" finding="Times are your own. Knockout matches follow on from the Swiss, so their start can move.">
      <Rows label="Rounds to come" className="sm:grid sm:grid-cols-2 sm:gap-x-12">
        {left.map(r => (
          <Row key={r.roundId} size="sm" title={r.stage === 'swiss' ? roundLabel(r.stage, r.number) : r.stage === 'semi' ? 'Semifinals' : 'Final'} value={<LocalTime iso={r.startsAt as string} />} />
        ))}
      </Rows>
    </Section>
  );
}
