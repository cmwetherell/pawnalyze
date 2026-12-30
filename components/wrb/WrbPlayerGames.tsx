'use client';

import { useEffect, useState } from 'react';

import { GameViewer } from '@/components/chess/GameViewer';
import { PieceDot } from '@/components/chess/PieceDot';
import { Flag } from '@/components/ui/Flag';
import { Pips } from '@/components/ui/Pips';
import { Row, Rows } from '@/components/ui/Rows';
import { Spinner } from '@/components/ui/Spinner';
import { TextLink } from '@/components/ui/TextLink';
import { setHash, useHash } from '@/hooks/useUrlParam';
import { LICHESS } from '@/lib/live/feed';
import { withTimeout } from '@/lib/live/store';
import { RESULT_WORDS, type PlayerEntry } from '@/lib/wrb/player';

interface Side { name: string; rating?: number }
interface WrbPlayerGamesProps { me: Side; entries: PlayerEntry[] }

/** One row per round; a finished game opens a replay under it. The open one lives in the hash, so it can be shared. */
export function WrbPlayerGames({ me, entries }: WrbPlayerGamesProps) {
  const hash = useHash();
  return (
    <Rows label="Games by round">
      {entries.map(e => {
        const lead = <span className="w-10 whitespace-nowrap type-data text-ink-3">{e.short}</span>;
        if (!e.game) return <Row key={e.key} id={e.key} size="sm" lead={<>{lead}<span aria-hidden className="w-6" /></>} title={<span className="font-normal text-ink-3">No game</span>} />;
        const g = e.game;
        const over = g.score !== null;
        const open = over && hash === e.key;
        const word = over ? RESULT_WORDS[g.score as 0 | 0.5 | 1] : null;
        const opponent: Side = { name: g.oppName, rating: g.oppRating ?? undefined };
        return (
          <Row
            key={e.key} id={e.key} size="sm" expanded={open}
            toggle={{
              text: !over ? (g.live ? 'Live' : 'Not played yet') : open ? 'Hide' : 'Replay',
              label: over ? `${open ? 'Hide' : 'Replay'} ${e.label.toLowerCase()} against ${g.oppName}` : `${e.label}: ${g.live ? 'being played' : 'not played yet'}`,
              onToggle: () => setHash(open ? '' : e.key), disabled: !over,
            }}
            lead={<>{lead}<span className="flex w-6">{g.oppFed && <Flag code={g.oppFed} size="sm" decorative />}</span></>}
            // 44px tall, over the line of facts under it, which is not a control.
            title={g.oppHref ? <TextLink quiet href={g.oppHref} className="relative -mb-4 -mt-2 inline-block pb-4 pt-2">{g.oppName}</TextLink> : g.oppName}
            meta={
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="inline-flex items-center gap-1.5"><PieceDot side={g.color} />{g.color === 'white' ? 'White' : 'Black'}</span>
                {g.oppRating && <span className="tnum">{g.oppRating}</span>}
                {g.oppFed && <span>{g.oppFed}</span>}
              </span>
            }
            value={word && (
              <span className="flex items-center gap-2">
                <span className="hidden font-normal text-ink-2 sm:inline">{word.word}</span>
                <Pips kind="result" items={[{ label: word.word, letter: word.letter, tone: word.tone }]} />
              </span>
            )}
          >
            {open && (
              <div className="pb-6 pt-2">
                <LichessReplay path={g.path} white={g.color === 'white' ? me : opponent} black={g.color === 'white' ? opponent : me} result={g.result as string} orientation={g.color === 'white' ? 'w' : 'b'} />
              </div>
            )}
          </Row>
        );
      })}
    </Rows>
  );
}

/** The moves alone: no headers, no comments, no side lines. */
function movesOf(pgn: string): string {
  let text = pgn.replace(/^\[.*\]\s*$/gm, '').replace(/\{[^}]*\}/g, ' ');
  for (let prev = ''; prev !== text;) { prev = text; text = text.replace(/\([^()]*\)/g, ' '); }
  return text.replace(/\d+\.\.\./g, ' ').replace(/(1-0|0-1|1\/2-1\/2|\*)\s*$/, '').replace(/\s+/g, ' ').trim();
}

interface LichessReplayProps { path: string; white: Side; black: Side; result: string; orientation: 'w' | 'b' }

/** Reads the moves from Lichess when the row is opened: they are not stored here. */
function LichessReplay({ path, ...game }: LichessReplayProps) {
  const [moves, setMoves] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const ctl = new AbortController();
    fetch(`${LICHESS}/api/study/${path}.pgn?clocks=false&comments=false`, { signal: withTimeout(ctl.signal, 15_000) })
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); })
      .then(t => setMoves(movesOf(t)))
      .catch(() => { if (!ctl.signal.aborted) setFailed(true); });
    return () => ctl.abort();
  }, [path]);
  if (failed) return <p className="py-3 type-small text-ink-2">The moves could not be loaded. <TextLink href={`${LICHESS}/broadcast/-/-/${path}`}>Open the game on Lichess</TextLink></p>;
  if (moves === null) return <p role="status" className="flex items-center gap-2 py-3 type-small text-ink-2"><Spinner />Loading the moves</p>;
  return <GameViewer moves={moves} {...game} />;
}
