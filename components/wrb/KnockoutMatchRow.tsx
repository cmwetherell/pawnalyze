import { MatchRow, type MatchSide } from '@/components/chess/MatchRow';
import { Flag } from '@/components/ui/Flag';
import { formatPct } from '@/lib/format';
import { formatPoints, printName } from '@/lib/wrb/config';
import type { WrbPlayer } from '@/lib/wrb/types';

interface KnockoutMatchRowProps {
  players: [WrbPlayer, WrbPlayer];
  /** Null before the first game. */
  score: [number, number] | null;
  winner: number | null;
  /** Chance to win the match or the title, per side. */
  chances?: [number, number];
  /** What the chances are of. */
  chanceOf?: string;
  status?: string;
}

/** A match of the knockout: who, the score, and how likely. */
export function KnockoutMatchRow({ players, score, winner, chances, chanceOf, status }: KnockoutMatchRowProps) {
  const side = (i: 0 | 1): MatchSide => ({
    lead: <Flag code={players[i].fed} size="md" decorative />,
    name: printName(players[i].name, players[i].fed),
    meta: chances && winner === null ? `${formatPct(chances[i], 0)} ${chanceOf ?? ''}` : String(players[i].rating),
    emphasis: winner === players[i].fideId,
    muted: winner !== null && winner !== players[i].fideId,
  });
  return <MatchRow home={side(0)} away={side(1)} result={score ? `${formatPoints(score[0])} – ${formatPoints(score[1])}` : undefined} status={status} />;
}
