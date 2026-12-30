import { knockoutMatches } from './standings';
import type { OddsPoint, WrbGame, WrbRound } from './types';

/** Last round of the Swiss of which every game is over and stored; rounds after a gap do not count. */
export function lastCompleteRound(rounds: WrbRound[], games: WrbGame[]): number {
  let done = 0;
  for (let r = 1; ; r++) {
    const parts = rounds.filter(x => x.stage === 'swiss' && x.number === r);
    // A game nobody gave a result must not hold everything up once play has gone on.
    const movedOn = rounds.some(x => (x.stage !== 'swiss' || x.number > r) && x.status !== 'scheduled');
    const complete = parts.length > 0 && parts.every(p => {
      const own = games.filter(g => g.roundId === p.roundId);
      return p.status === 'finished' && own.length > 0 && (own.every(g => g.result !== null) || movedOn);
    });
    if (!complete) return done;
    done = r;
  }
}

/** Name of the knockout state in the odds table. */
export const KO_SEQ = 100;
export const finishedKnockoutGames = (games: WrbGame[]): number => games.filter(g => g.stage !== 'swiss' && g.result !== null).length;

export function champion(games: WrbGame[]): number | null {
  return knockoutMatches(games).find(m => m.stage === 'final')?.winner ?? null;
}

/** "After round 13", "Semifinals, after 3 games" */
export function seqLabel(seq: number): string {
  if (seq === 0) return 'Before round 1';
  if (seq <= KO_SEQ) return `After round ${seq}`;
  const played = seq - KO_SEQ;
  return `After ${played} knockout game${played === 1 ? '' : 's'}`;
}

/** The newest forecast, likeliest champion first. */
export function latestOdds(odds: OddsPoint[]): { seq: number | null; odds: OddsPoint[] } {
  const seq = odds.length ? Math.max(...odds.map(o => o.seq)) : null;
  return { seq, odds: odds.filter(o => o.seq === seq).sort((a, b) => b.pTitle - a.pTitle || b.pTop4 - a.pTop4) };
}
