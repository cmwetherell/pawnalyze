'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';

import { FaceOff, type FaceOffSide } from '@/components/chess/FaceOff';
import { Button } from '@/components/ui/Button';
import { LiveDot } from '@/components/ui/LiveDot';
import { usePoll } from '@/hooks/usePoll';
import { cn } from '@/lib/utils';
import { KNOCKOUT_GAMES, WRB_EVENTS, formatPoints } from '@/lib/wrb/config';
import { PollStore, parseBoards, type LiveBoard } from '@/lib/wrb/live';
import { matchBetween, matchLine, type KnockoutScore, type StageGame } from '@/lib/wrb/knockout';
import type { WrbEvent } from '@/lib/wrb/types';

const BOARDS_EVERY_MS = 15_000;
const PAGE_EVERY_MS = 60_000;

export interface StageSide { fideId: number; name: string; short: string; role: string; rating: number; flag: string; portrait: { src: string; alt: string } }
export interface StageDuel { sides: [StageSide, StageSide]; /** 0..1 for the first to win the match; null before there are odds. */ p1: number | null }

interface KnockoutStageProps {
  event: WrbEvent;
  stage: 'semi' | 'final';
  duels: StageDuel[];
  /** The games as the last sync knew them. */
  games: StageGame[];
  /** Lichess round that holds the games of this stage; null where there is none to follow. */
  roundId: string | null;
  /** What the odds know, in words. */
  oddsNote: string;
  size: 'hero' | 'feature';
  /** Asks the server for new odds now and then: where nothing else on the page does. */
  refresh?: boolean;
  credit?: ReactNode;
}

const toGames = (boards: LiveBoard[]): StageGame[] => boards.map(b => ({
  gameId: b.id, number: b.game, whiteId: b.white.fideId, blackId: b.black.fideId,
  result: b.result === null ? null : b.result === '1-0' || b.result === '0-1' ? b.result : '1/2-1/2',
  clocks: b.result === null ? [b.white.clock, b.black.clock] : undefined,
}));

/** The matches being played: faces, chances, and every game, with scores and clocks straight from Lichess. */
export function KnockoutStage({ event, stage, duels, games, roundId, oddsNote, size, refresh = false, credit }: KnockoutStageProps) {
  const over = duels.every(d => matchBetween(games, d.sides[0].fideId, d.sides[1].fideId).winner !== null);
  const follow = !over && roundId !== null;
  const { data } = usePoll<LiveBoard[]>(() => new PollStore(
    follow ? [`/api/broadcast/-/-/${roundId}`] : [], json => (json.length > 0 ? parseBoards(json) : []), () => (follow ? BOARDS_EVERY_MS : null),
  ));
  const router = useRouter();
  useEffect(() => {
    if (!refresh || over) return;
    const id = setInterval(() => { if (!document.hidden) router.refresh(); }, PAGE_EVERY_MS);
    return () => clearInterval(id);
  }, [refresh, over, router]);
  const live = data && data.length >= games.length ? toGames(data) : games;

  // A match still open stands first.
  const isWon = (d: StageDuel) => matchBetween(live, d.sides[0].fideId, d.sides[1].fideId).winner !== null;
  const ordered = [...duels].sort((x, y) => Number(isWon(x)) - Number(isWon(y)));

  return (
    <div className="flex flex-col gap-12 md:gap-16">
      {ordered.map(({ sides, p1 }, i) => {
        const [a, b] = sides;
        const m = matchBetween(live, a.fideId, b.fideId);
        const champion = stage === 'final' && m.winner !== null ? sides.find(s => s.fideId === m.winner) : undefined;
        // Lichess can list a fourth game after the match is won: nobody plays it.
        const playing = m.winner === null ? m.games.find(g => g.result === null) : undefined;
        const face = (s: StageSide, id: 1 | 2): FaceOffSide => ({
          id, name: s.short, role: s.role, isChampion: s === champion, rating: s.rating, flag: s.flag, portrait: { ...s.portrait, cutout: true },
        });
        const done = m.games.filter(g => g.result !== null).length;
        return (
          <FaceOff
            key={a.fideId} variant={size}
            sides={[face(a, 1), face(b, 2)]}
            p1={champion ? null : m.winner !== null ? (m.winner === a.fideId ? 1 : 0) : p1}
            score={`${formatPoints(m.score[0])} – ${formatPoints(m.score[1])}`}
            scoreLabel={playing ? `Game ${playing.number} live` : m.winner !== null ? 'Final score' : done > 0 ? `After ${done} game${done === 1 ? '' : 's'}` : 'Not started'}
            notes={champion || p1 === null ? undefined : [stage === 'semi' ? 'Chance to reach the final' : 'Chance to win the title', oddsNote]}
            verdict={
              <>
                <p>{champion ? 'The final, game by game.' : matchLine(m, stage, [a.fideId, b.fideId], [a.name, b.name])}</p>
                <GameStrip event={event} stage={stage} match={m} left={a.fideId} />
              </>
            }
            actions={playing && <Button variant="primary" live href={boardHref(event, stage, playing.gameId)}>Watch game {playing.number} live</Button>}
            champion={champion ? { name: champion.name, line: 'World blitz champion' } : null}
            credit={i === duels.length - 1 ? credit : undefined}
          />
        );
      })}
    </div>
  );
}

const boardHref = (event: WrbEvent, stage: 'semi' | 'final', gameId: string) => `${WRB_EVENTS[event].href}?round=${stage === 'semi' ? 'sf' : 'final'}&board=${gameId}#live`;
const clock = (s: number | null | undefined) => (s === null || s === undefined ? '–' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);

/** One cell a game, scored as the faces stand: left, right. */
function GameStrip({ event, stage, match, left }: { event: WrbEvent; stage: 'semi' | 'final'; match: KnockoutScore; left: number }) {
  const playing = match.winner === null ? match.games.find(x => x.result === null) : undefined;
  const count = Math.max(KNOCKOUT_GAMES, ...match.games.map(g => g.number));
  return (
    <ol aria-label="Games of the match" className={cn('mt-6 grid gap-x-2 md:gap-x-4', count > KNOCKOUT_GAMES ? 'grid-cols-5' : 'grid-cols-4')}>
      {Array.from({ length: count }, (_, i) => {
        // Lichess lists the next game before this one is over.
        const g = match.games.find(x => x.number === i + 1 && (x.result !== null || x === playing));
        const isLeftWhite = g?.whiteId === left;
        const label = i + 1 > KNOCKOUT_GAMES ? 'Decider' : `Game ${i + 1}`;
        const white = g?.result === '1-0' ? '1' : g?.result === '0-1' ? '0' : '½';
        const black = g?.result === '1-0' ? '0' : g?.result === '0-1' ? '1' : '½';
        const clocks = g?.clocks && (isLeftWhite ? g.clocks : [g.clocks[1], g.clocks[0]]);
        return (
          <li key={i} className={cn('relative min-w-0 border-t-2 pt-2', g ? (g.result === null ? 'border-live' : 'border-rule') : 'border-line')}>
            <div className="type-label text-ink-2">{g && g.result === null ? <LiveDot label={label} /> : label}</div>
            <div className={cn('mt-1 whitespace-nowrap tnum', g && g.result !== null ? 'type-h3 text-ink' : 'type-small text-ink-3')}>
              {!g ? (match.winner !== null ? 'Not needed' : 'To come')
                : (
                  <Link href={boardHref(event, stage, g.gameId)} aria-label={`${label}, ${g.result === null ? 'being played' : g.result}`} className="after:absolute after:inset-0">
                    {g.result === null ? (clocks ? `${clock(clocks[0])} | ${clock(clocks[1])}` : 'Live') : isLeftWhite ? `${white} – ${black}` : `${black} – ${white}`}
                  </Link>
                )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
