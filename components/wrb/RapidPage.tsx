import { LineChart } from '@/components/charts/LineChart';
import { PortraitRow } from '@/components/chess/PortraitRow';
import { MatchRow, type MatchSide } from '@/components/chess/MatchRow';
import { Page } from '@/components/layout/Page';
import { Section } from '@/components/layout/Section';
import { EmptyState } from '@/components/ui/EmptyState';
import { Flag } from '@/components/ui/Flag';
import { TextLink } from '@/components/ui/TextLink';
import { medalTone, seriesTone } from '@/lib/theme/tones';
import { WRB_EVENTS, familyName, formatPoints, playerHref, printName } from '@/lib/wrb/config';
import { WRB_PHOTOS } from '@/lib/wrb/photos';
import { lastCompleteRound } from '@/lib/wrb/progress';
import { getWrbData } from '@/lib/wrb/queries';
import { standings, whitePoints, type Standing } from '@/lib/wrb/standings';
import type { WrbEvent, WrbGame, WrbPlayer } from '@/lib/wrb/types';
import { StandingsTable } from './StandingsTable';
import { WrbHead } from './WrbHead';
import { WrbPhotoCredits, WrbPhotoLine } from './WrbPhotoCredits';

const CHART_LINES = 6;
const UPSETS = 8;
const LAST_BOARDS = 8;
const name = (p: WrbPlayer) => printName(p.name, p.fed);

/** Points after each round, from the start. */
const running = (s: Standing): number[] => s.form.reduce<number[]>((out, p) => [...out, (out.at(-1) ?? 0) + (p ?? 0)], []);

/** The finished rapid championship: who won, how, and the full table. */
export async function RapidPage({ event }: { event: WrbEvent }) {
  const cfg = WRB_EVENTS[event];
  const { players, rounds, games } = await getWrbData(event);
  const byId = new Map(players.map(p => [p.fideId, p]));
  const table = standings(players, games, cfg.rounds);
  const complete = lastCompleteRound(rounds, games) === cfg.rounds;
  const official = players.some(p => p.official?.afterRound === cfg.rounds);
  const [first, second, third] = table;

  if (!official || !first || !second || !third) {
    return (
      <Page kind="dashboard">
        <WrbHead event={event} status={{ text: 'Finished', done: true }} facts={[`${cfg.rounds}-round Swiss`]} />
        <Section label="Results" layout="plain" rule={false}><EmptyState title="The results are being loaded" body="They appear here within a few minutes." /></Section>
      </Page>
    );
  }

  const medalists = [first, second, third];
  const margin = first.points - second.points;
  const wdl = (s: Standing) => [1, 0.5, 0].map(v => s.form.filter(f => f === v).length);
  const [w, d, l] = wdl(first);
  const seeded = [...players].sort((a, b) => b.rating - a.rating).findIndex(p => p.fideId === first.fideId) + 1;

  return (
    <Page kind="dashboard">
      <WrbHead
        event={event} status={{ text: 'Finished', done: true }}
        lead={`${name(first.player)} won the title with ${formatPoints(first.points)} points from ${cfg.rounds} rounds, ${margin === 0 ? 'on tiebreak' : `${formatPoints(margin)} ahead of the field`}.`}
        facts={[`${cfg.rounds}-round Swiss, Dec 26 to 28`, `${players.length} players`]}
      />
      <Section
        id="podium" rule={false} title={`${name(first.player)} is world champion`}
        finding={complete ? `${w} wins, ${d} draws and ${l === 0 ? 'no losses' : l === 1 ? '1 loss' : `${l} losses`}, from ${ordinal(seeded)} place on the rating list.` : undefined}
      >
        <PortraitRow
          label="Medalists" credit={<WrbPhotoLine ids={medalists.map(m => m.fideId)} />}
          places={medalists.map((s, i) => ({
            key: s.fideId, href: playerHref(event, s.fideId), medal: (i + 1) as 1 | 2 | 3, tone: medalTone((i + 1) as 1 | 2 | 3), name: name(s.player), flag: s.player.fed, portrait: WRB_PHOTOS[s.fideId],
            stats: [
              { label: 'Points', value: formatPoints(s.points) },
              ...(s.player.performance ? [{ label: 'Performance', value: s.player.performance }] : []),
            ],
            note: s.points === table[s.rank]?.points ? `Ahead of ${familyName(table[s.rank].player.name)} on tiebreak` : undefined,
          }))}
        />
      </Section>
      {complete && <Race table={table} />}
      {complete && <LastRound event={event} games={games} byId={byId} round={cfg.rounds} />}
      {complete && <Upsets event={event} games={games} byId={byId} />}
      <Section
        id="standings" title="Final standings" layout="wide" finding="Level on points, Buchholz Cut 1 decides: the points of a player’s opponents, without the lowest."
        note={<>Ranks and tiebreaks from <TextLink href={cfg.chessResults}>chess-results</TextLink>. Games and performance ratings from the <TextLink href={`https://lichess.org/broadcast/-/${cfg.tours[0].id}`}>Lichess broadcast</TextLink>.</>}
      >
        <StandingsTable base={cfg.href} rows={table} label="Final standings" first={25} medals />
      </Section>
      <WrbPhotoCredits ids={medalists.map(m => m.fideId)} />
    </Page>
  );
}

function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
}

function Race({ table }: { table: Standing[] }) {
  const n = table[0].form.length;
  const totals = new Map(table.map(s => [s.fideId, running(s)]));
  const lead = Array.from({ length: n }, (_, r) => Math.max(...[...totals.values()].map(t => t[r])));
  const shown = table.slice(0, CHART_LINES);
  const winner = shown[0];
  const behind = (s: Standing) => (totals.get(s.fideId) as number[]).map((p, r) => p - lead[r]);
  const mine = behind(winner);
  const alone = (r: number) => mine[r] === 0 && [...totals.entries()].every(([id, t]) => id === winner.fideId || t[r] < lead[r]);
  let from = n;
  while (from > 1 && mine[from - 2] === 0) from--;
  let sole = n;
  while (sole > 1 && alone(sole - 2)) sole--;
  const labels = Array.from({ length: n }, (_, i) => String(i + 1));
  const text = (v: number) => (v === 0 ? 'level' : `−${formatPoints(-v)}`);
  return (
    <Section
      id="race" title="How it was won"
      finding={<>{name(winner.player)} was {from === 1 ? 'in the lead after every round' : `in or level with the lead for good from round ${from}`}{sole > from || from === 1 ? <>, and <strong className="font-medium text-ink">alone in front from round {sole}</strong></> : ''}.</>}
    >
      <LineChart
        caption="Points behind the leader after each round"
        ariaLabel={`Points behind the leader after each round for the first ${shown.length}. ${name(winner.player)} finished in front.`}
        series={shown.map((s, i) => ({ id: String(s.fideId), label: familyName(s.player.name), values: behind(s), texts: behind(s).map(text), tone: seriesTone(i), emphasis: i === 0 ? 'strong' : 'context' }))}
        x={{ labels, titles: labels.map(r => `After round ${r}`) }}
        y={{ max: 0, format: 'signed' }}
        height={{ desktop: 340, phone: 280 }}
        table={{ columns: ['Round', ...shown.map(s => familyName(s.player.name))], rows: labels.map((r, i) => [r, ...shown.map(s => formatPoints((totals.get(s.fideId) as number[])[i]) || '0')]) }}
      />
    </Section>
  );
}

function sides(event: WrbEvent, g: WrbGame, byId: Map<number, WrbPlayer>): [MatchSide, MatchSide] {
  const w = whitePoints(g.result ?? '1/2-1/2');
  const side = (id: number | null, fallback: string, points: number): MatchSide => {
    const p = id === null ? undefined : byId.get(id);
    return { name: p ? name(p) : fallback, href: p && playerHref(event, p.fideId), meta: p ? String(p.rating) : undefined, lead: p && <Flag code={p.fed} decorative />, emphasis: points === 1, muted: points === 0 };
  };
  return [side(g.whiteId, g.whiteName, w), side(g.blackId, g.blackName, 1 - w)];
}
const RESULT = { '1-0': '1–0', '0-1': '0–1', '1/2-1/2': '½–½' } as const;

function GameList({ event, games, byId, status }: { event: WrbEvent; games: WrbGame[]; byId: Map<number, WrbPlayer>; status?: (g: WrbGame) => string }) {
  return (
    <div className="border-t border-line md:grid md:grid-cols-2 md:gap-x-12">
      {games.map(g => {
        const [home, away] = sides(event, g, byId);
        return <MatchRow key={g.gameId} home={home} away={away} result={g.result && RESULT[g.result]} status={status?.(g)} />;
      })}
    </div>
  );
}

function LastRound({ event, games, byId, round }: { event: WrbEvent; games: WrbGame[]; byId: Map<number, WrbPlayer>; round: number }) {
  // Lichess splits the open section over two broadcasts; the board of the leaders is the first of the smaller one.
  const own = games.filter(g => g.number === round);
  const size = new Map<string, number>();
  for (const g of own) size.set(g.roundId, (size.get(g.roundId) ?? 0) + 1);
  const top = own.sort((a, b) => (size.get(a.roundId) ?? 0) - (size.get(b.roundId) ?? 0) || a.board - b.board).slice(0, LAST_BOARDS);
  const decided = top.filter(g => g.result !== '1/2-1/2').length;
  return (
    <Section id="last-round" title="The last round" finding={`${decided} of the ${top.length} top games had a winner. White is on the left.`}>
      <GameList event={event} games={top} byId={byId} />
    </Section>
  );
}

function Upsets({ event, games, byId }: { event: WrbEvent; games: WrbGame[]; byId: Map<number, WrbPlayer> }) {
  const gap = (g: WrbGame) => {
    const [w, b] = [g.whiteId, g.blackId].map(id => (id === null ? undefined : byId.get(id)));
    if (!w || !b || !g.result || g.result === '1/2-1/2') return 0;
    return g.result === '1-0' ? b.rating - w.rating : w.rating - b.rating;
  };
  const top = [...games].sort((a, b) => gap(b) - gap(a)).slice(0, UPSETS).filter(g => gap(g) > 0);
  if (top.length === 0) return null;
  const g = top[0];
  const [w, l] = (g.result === '1-0' ? [g.whiteId, g.blackId] : [g.blackId, g.whiteId]).map(id => byId.get(id as number) as WrbPlayer);
  return (
    <Section id="upsets" title="Biggest upsets" finding={`${name(w)} beat ${name(l)} in round ${g.number}, from ${gap(g)} rating points below.`}>
      <GameList event={event} games={top} byId={byId} status={x => `Round ${x.number}, ${gap(x)} points apart`} />
    </Section>
  );
}
