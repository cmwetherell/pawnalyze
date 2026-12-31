'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

import { GameView } from '@/components/live/LiveGame';
import { Container } from '@/components/layout/Container';
import { Section } from '@/components/layout/Section';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Flag } from '@/components/ui/Flag';
import { LocalTime } from '@/components/ui/LocalTime';
import { Row, Rows } from '@/components/ui/Rows';
import { ScrollRow } from '@/components/ui/ScrollRow';
import { Segmented, type SegmentedItem } from '@/components/ui/Segmented';
import { useNow } from '@/hooks/useNow';
import { usePoll } from '@/hooks/usePoll';
import { setUrlParam, useUrlParam } from '@/hooks/useUrlParam';
import { WHOLE_STAGE, roundLabel } from '@/lib/wrb/config';
import { gameOn } from '@/lib/wrb/knockout';
import { PollStore, currentRound, parseBoards, parseLiveRounds, roundKey, roundShort, type LiveBoard, type LiveRound, type LiveSide } from '@/lib/wrb/live';

const ROUNDS_EVERY_MS = 45_000;
const BOARDS_EVERY_MS = 12_000;
const PAGE_EVERY_MS = 60_000;
/** Boards listed before "Show all". */
const FIRST_BOARDS = 10;

type Unit = 'round' | 'game';

interface BlitzLiveProps {
  /** Address of the event; its players are under it. */
  base: string;
  /** Lichess broadcasts to follow: top boards of the Swiss, then the knockout. */
  tours: string[];
  /** Rounds as the last sync knew them, so the picker is there from the start. */
  initial: LiveRound[];
  /** The champion is known: no more polling. */
  over: boolean;
  /** A match between two players has one game in each round, and calls it that. */
  unit?: Unit;
}

/** The rounds, the boards of one round, and one game of it, straight from Lichess. */
export function BlitzLive({ base, tours, initial, over, unit = 'round' }: BlitzLiveProps) {
  const { data, failed } = usePoll(() => new PollStore(tours.map(id => `/api/broadcast/${id}`), parseLiveRounds, () => (over ? null : ROUNDS_EVERY_MS)));
  const now = useNow(1000);
  const wanted = useUrlParam('round');

  // The odds and the standings on this page come from the server: ask again while the event is on.
  const router = useRouter();
  useEffect(() => {
    if (over) return;
    const id = setInterval(() => { if (!document.hidden) router.refresh(); }, PAGE_EVERY_MS);
    return () => clearInterval(id);
  }, [over, router]);

  // Rounds of a stage that is over are no longer asked for.
  const fresh = new Map((data ?? []).map(r => [roundKey(r), r]));
  const all = [...initial.map(r => fresh.get(roundKey(r)) ?? r), ...(data ?? []).filter(r => !initial.some(i => roundKey(i) === roundKey(r)))];
  // Games of a match that may never be played stay out until they are.
  const rounds = all.filter(r => r.stage === 'swiss' || r.ongoing || r.finished || r.startsAt !== null);
  const auto = now === null || !data ? null : currentRound(rounds, now);
  const round = rounds.find(r => roundKey(r) === wanted) ?? auto;
  const next = now === null ? null : rounds.find(r => !r.finished && !r.ongoing && r.startsAt !== null && r.startsAt > now) ?? null;

  return (
    <div id="live">
      <Container className="pb-4 md:pb-6">
        <RoundPicker unit={unit} rounds={rounds} current={round ? roundKey(round) : null} clock={now !== null} onPick={k => { setUrlParam('board', null); setUrlParam('round', auto && k === roundKey(auto) ? null : k); }} />
        {next && !rounds.some(r => r.ongoing) && (
          <p className="mt-3 type-small text-ink-2">
            Next: {roundLabel(next.stage, next.number, unit).toLowerCase()}, <LocalTime iso={new Date(next.startsAt as number).toISOString()} />.
          </p>
        )}
      </Container>
      {round
        ? <RoundView unit={unit} base={base} key={round.id} round={round} />
        : (
          <Section label="Game" layout="plain" rule={false}>
            <EmptyState busy title={failed ? 'Lichess cannot be reached right now' : 'Loading the broadcast'} body={failed ? 'Trying again.' : undefined} />
          </Section>
        )}
    </div>
  );
}

interface RoundPickerProps { unit: Unit; rounds: LiveRound[]; current: string | null; /** Local times are known. */ clock: boolean; onPick: (key: string) => void }

function RoundPicker({ unit, rounds, current, clock, onPick }: RoundPickerProps) {
  const items = rounds.map((r): SegmentedItem => {
    const when = clock && r.startsAt ? new Date(r.startsAt).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : null;
    const name = roundLabel(r.stage, r.number, unit);
    return {
      value: roundKey(r), label: roundShort(r), dot: r.ongoing, muted: !r.ongoing && !r.finished,
      href: `?round=${roundKey(r)}`, hint: when ?? undefined,
      ariaLabel: [name, r.ongoing ? 'live' : r.finished ? 'finished' : null, when].filter(Boolean).join(', '),
    };
  });
  return (
    <ScrollRow label={unit === 'game' ? 'Games' : 'Rounds'} bleed follow='[aria-current="page"]' followKey={`${current}-${rounds.length}`}>
      <Segmented role="nav" ariaLabel={unit === 'game' ? 'Games' : 'Rounds'} size="sm" full items={items} value={current ?? ''} onChange={onPick} className="flex-nowrap" />
    </ScrollRow>
  );
}

function RoundView({ unit, base, round }: { unit: Unit; base: string; round: LiveRound }) {
  // The games of a match join the round one after the other.
  const whole = round.number === WHOLE_STAGE;
  const { data: boards, failed } = usePoll<LiveBoard[]>(() => new PollStore(
    [`/api/broadcast/-/-/${round.id}`], parseBoards,
    list => (list.length > 0 && list.every(b => b.result !== null) ? (round.finished && !whole ? null : whole ? 20_000 : 60_000) : BOARDS_EVERY_MS),
  ));
  const wanted = useUrlParam('board');
  const name = roundLabel(round.stage, round.number, unit);
  // The board on show stays on show when its game ends; a new round starts on its first board, a match on its latest game.
  const first = (whole ? gameOn(boards ?? []) ?? boards?.findLast(b => b.result !== null) ?? boards?.at(-1) : boards?.[0]) ?? null;
  const board = boards?.find(b => b.id === wanted) ?? first;
  const shown = useMemo(() => ({ id: round.id, gameNo: 0, startsAt: round.startsAt, finished: round.finished }), [round]);

  if (!board) {
    return (
      <Section label="Game" layout="plain" rule={false}>
        {boards
          ? <EmptyState title={`${name} has no pairings yet`} body="The boards appear here as soon as the arbiters publish them." />
          : <EmptyState busy title={failed ? 'Lichess cannot be reached right now' : `Loading ${name.toLowerCase()}`} body={failed ? 'Trying again.' : undefined} />}
      </Section>
    );
  }
  return (
    <GameView key={board.id} round={shown} gameId={board.id} label={whole ? roundLabel(round.stage, board.game) : unit === 'game' ? name : `${name}, board ${board.board}`} playerHref={id => `${base}/players/${id}`}>
      <BoardList boards={whole ? [...(boards ?? [])].reverse() : boards ?? []} title={name} byGame={whole} current={board.id} onPick={id => setUrlParam('board', id === first?.id ? null : id)} />
    </GameView>
  );
}

const fmtClock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

function BoardList({ boards, title, byGame, current, onPick }: { boards: LiveBoard[]; title: string; /** Numbered by game of the match, not by board. */ byGame: boolean; current: string; onPick: (id: string) => void }) {
  const [all, setAll] = useState(false);
  const playing = boards.filter(b => b.result === null).length;
  const side = (s: LiveSide) => <span className="inline-flex min-w-0 items-center gap-2">{s.fed && <Flag code={s.fed} size="xs" decorative />}{s.name.split(',')[0]}</span>;
  const list = all ? boards : boards.filter((b, i) => i < FIRST_BOARDS || b.id === current);
  if (boards.length < 2) return null;
  return (
    <Section
      id="boards" title={`${title}: the ${byGame ? 'games' : 'boards'}`} layout="wide"
      finding={playing > 0 ? `${playing} of ${boards.length} games still being played. Pick one to follow it on the board.` : `${byGame ? `${boards.length} games played so far` : `All ${boards.length} games are over`}. Pick one to replay it on the board.`}
    >
      <Rows label={`Boards of ${title.toLowerCase()}`} className="lg:grid lg:grid-cols-2 lg:gap-x-12">
        {list.map(b => (
          <Row
            key={b.id} size="sm" onClick={() => onPick(b.id)} selected={b.id === current} lead={<span className="type-data text-ink-3">{byGame ? b.game : b.board}</span>}
            title={<span className="flex flex-wrap items-center gap-x-2">{side(b.white)}<span aria-hidden className="text-ink-3">–</span>{side(b.black)}</span>}
            meta={b.white.rating && b.black.rating ? `${b.white.rating} against ${b.black.rating}` : undefined}
            value={b.result?.replace('-', '–') ?? (b.white.clock !== null && b.black.clock !== null ? <span className="font-normal text-ink-2">{fmtClock(b.white.clock)} | {fmtClock(b.black.clock)}</span> : 'Live')}
          />
        ))}
      </Rows>
      {!all && boards.length > list.length && <Button className="mt-6" size="sm" onClick={() => setAll(true)}>Show all {boards.length} boards</Button>}
    </Section>
  );
}
