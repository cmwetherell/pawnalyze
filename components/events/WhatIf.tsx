'use client';

import { useEffect, useState } from 'react';

import { MatchRow } from '@/components/chess/MatchRow';
import { PieceDot } from '@/components/chess/PieceDot';
import { ScenarioPanel } from '@/components/chess/ScenarioPanel';
import { BottomBar } from '@/components/layout/BottomBar';
import { Split } from '@/components/layout/Split';
import { Button } from '@/components/ui/Button';
import { Callout } from '@/components/ui/Callout';
import type { PickOption } from '@/components/ui/PickToggle';
import type { EventOdds } from '@/lib/events/types';
import { WHAT_IF_NOISE, WHAT_IF_SIMS, type Picks, type WhatIfAnswer, type WhatIfGame, type WhatIfStart } from '@/lib/events/whatif';
import { formatPct } from '@/lib/format';
import { cn } from '@/lib/utils';
import { OddsTable, type OddsPlayer } from './OddsTable';
import { makeSolver } from './solver';

const TABLE = 'odds-table';
const PANEL = 'what-if';
type Result = 'win' | 'draw' | 'loss';
const POINTS = { win: 1, draw: 0.5, loss: 0 } as const;
const RESULT = (points: number): Result => (points === 1 ? 'win' : points === 0 ? 'loss' : 'draw');

interface WhatIfProps {
  start: WhatIfStart;
  /** As they stand. */
  odds: EventOdds[];
  players: Record<number, OddsPlayer>;
  /** What the lists call them. */
  short: Record<number, string>;
  base: string;
  top: number;
}

/** The odds of an event beside the games still to play: pick results, and the rest is played out again in the reader's browser. */
export function WhatIf({ start, odds, players, short, base, top }: WhatIfProps) {
  const { open, by } = start;
  const [picks, setPicks] = useState<Picks>({});
  const [answer, setAnswer] = useState<(WhatIfAnswer & { /** Picks it was made with. */ count: number }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const [solver] = useState(makeSolver);
  useEffect(() => solver.stop, [solver]);

  const count = Object.keys(picks).length;
  const play = (next: Picks) => {
    setPicks(next);
    if (Object.keys(next).length === 0) { solver.drop(); setAnswer(null); setBusy(false); return; }
    setBusy(true);
    solver.ask(start, next, a => { setAnswer({ ...a, count: Object.keys(next).length }); setBusy(false); });
  };
  const pick = (g: WhatIfGame, points: 1 | 0.5 | 0 | null) => {
    const { [g.id]: _, ...rest } = picks;
    play(points === null ? rest : { ...rest, [g.id]: points });
  };
  const reset = () => play({});

  const has = (g: WhatIfGame, id: string) => String(g.a) === id || String(g.b) === id;
  const keys = by === 'match' ? [] : by === 'round' ? [...new Set(open.map(g => String(g.number)))] : odds.map(o => String(o.fideId)).filter(id => open.some(g => has(g, id)));
  const key = chosen !== null && keys.includes(chosen) ? chosen : keys[0] ?? '';
  const inKey = (g: WhatIfGame, k: string) => (by === 'round' ? String(g.number) === k : has(g, k));
  const shown = by === 'match' ? open : open.filter(g => inKey(g, key));
  if (by === 'player') {
    // The strongest rivals first.
    const place = new Map(odds.map((o, i) => [String(o.fideId), i]));
    const rival = (g: WhatIfGame) => place.get(String(g.a) === key ? String(g.b) : String(g.a)) ?? 0;
    shown.sort((x, y) => rival(x) - rival(y) || x.number - y.number);
  }

  const scenario = answer && 'odds' in answer ? answer.odds : null;
  const failed = answer !== null && 'failed' in answer;
  const was = (id: number) => odds.find(o => o.fideId === id)?.pTitle ?? 0;
  // Whoever gains most is the news; when nothing moves enough to tell, that is.
  const mover = scenario?.filter(o => o.fideId > 0).reduce((a, b) => (Math.abs(b.pTitle - was(b.fideId)) > Math.abs(a.pTitle - was(a.fideId)) ? b : a));
  const moved = mover && Math.abs(mover.pTitle - was(mover.fideId)) >= WHAT_IF_NOISE;
  const made = answer?.count ?? 0;
  const results = made === 1 ? 'this result' : `these ${made} results`;
  const leader = scenario?.find(o => o.fideId > 0);

  const row = (g: WhatIfGame) => {
    const flip = by === 'player' && String(g.b) === key;
    const [home, away] = flip ? [g.b, g.a] : [g.a, g.b];
    const points = picks[g.id];
    const options: PickOption<Result>[] = [
      { value: 'win', label: `${short[home]} wins`, glyph: '1', tone: 'ink' },
      { value: 'draw', label: 'Draw', glyph: '=', tone: 'draw' },
      { value: 'loss', label: `${short[away]} wins`, glyph: '0', tone: 'ink' },
    ];
    const meta = (white: boolean) => g.colors && <span className="inline-flex items-center gap-1.5"><PieceDot side={white ? 'white' : 'black'} />{white ? 'White' : 'Black'}</span>;
    return (
      <MatchRow
        key={g.id} options={options}
        home={{ name: short[home], meta: meta(!flip) }} away={{ name: short[away], meta: meta(flip) }}
        legend={`${players[home].name} against ${players[away].name}${by === 'round' ? '' : `, game ${g.number}`}`}
        status={by === 'match' || (by === 'player' && start.config.cycles > 1) ? `Game ${g.number}` : undefined}
        pick={points === undefined ? null : RESULT(flip ? 1 - points : points)}
        onPick={r => pick(g, r === null ? null : flip ? (1 - POINTS[r]) as 1 | 0.5 | 0 : POINTS[r])}
      />
    );
  };

  return (
    <>
      <Split
        stickyAside
        main={
          <div id={TABLE} className="scroll-mt-20 flex flex-col gap-6">
            {/* On a phone the games are below the whole table. */}
            {count === 0 && <Button href={`#${PANEL}`} className="lg:hidden">What if? Pick results yourself</Button>}
            {failed && <Callout tone="negative" icon="error" action={<Button size="sm" onClick={() => play(picks)}>Try again</Button>}>Your browser could not work the odds out. The table shows them as they stand.</Callout>}
            {scenario && mover && (
              <Callout icon="check" role="status">
                {moved ? <>With {results}, {players[mover.fideId].name} {by === 'match' ? 'wins the match' : 'wins the event'} {formatPct(mover.pTitle, 0)} of the time, {mover.pTitle > was(mover.fideId) ? 'up' : 'down'} from {formatPct(was(mover.fideId), 0)}.</>
                  : <>{made === 1 ? 'This result hardly changes' : `These ${made} results hardly change`} anyone’s chances.</>}
                <p className="type-small text-ink-2">{WHAT_IF_SIMS.toLocaleString('en-US')} simulations, run in your browser.</p>
              </Callout>
            )}
            <div aria-busy={busy} className={cn('transition-opacity duration-in', busy && 'opacity-50')}>
              <OddsTable odds={scenario ?? odds} before={scenario ? odds : undefined} players={players} base={base} top={top} played={start.done > 0} match={by === 'match'} narrow />
            </div>
          </div>
        }
        aside={
          <div id={PANEL} className="scroll-mt-20"><ScenarioPanel
            title="What if?" collapsible fit scroll="lg"
            summary={by === 'player' ? 'Choose a player, then pick results. The odds follow.' : 'Pick results of games to come. The odds follow.'}
            rounds={keys.map(k => ({ key: k, label: by === 'round' ? `R${k}` : short[Number(k)], dot: open.some(g => g.id in picks && inKey(g, k)) ? 'pick' : null }))}
            roundsLabel={by === 'player' ? 'Players' : undefined}
            round={key} onRound={setChosen}
            note={count > 0 ? `${count} ${count === 1 ? 'result' : 'results'} picked` : undefined}
            primary={count > 0 ? <Button variant="secondary" icon="reset" onClick={reset} className="flex-1">Reset</Button> : undefined}
          >
            {shown.map(row)}
          </ScenarioPanel></div>
        }
      />
      {count > 0 && (
        <BottomBar label="What if" heroId={TABLE}>
          <a href={`#${TABLE}`} className="flex min-h-tap min-w-0 flex-1 items-center type-ui text-ink">
            <span className="truncate">{busy ? 'Working it out' : moved ? `${short[mover.fideId]} ${formatPct(mover.pTitle, 0)}, ${mover.pTitle > was(mover.fideId) ? 'up' : 'down'} from ${formatPct(was(mover.fideId), 0)}` : leader ? `${short[leader.fideId]} still ${formatPct(leader.pTitle, 0)} to win` : 'See the odds'}</span>
          </a>
          <Button size="sm" variant="quiet" onClick={reset}>Reset</Button>
        </BottomBar>
      )}
    </>
  );
}
