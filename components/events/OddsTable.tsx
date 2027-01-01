import Link from 'next/link';

import { Delta } from '@/components/ui/Delta';
import { Flag } from '@/components/ui/Flag';
import { Meter } from '@/components/ui/Meter';
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';
import type { EventOdds } from '@/lib/events/types';
import { WHAT_IF_NOISE } from '@/lib/events/whatif';
import { formatPct } from '@/lib/format';

/** What the table says of a player besides the odds. */
export interface OddsPlayer { name: string; flag: string; rating: number; /** "3½" */ points: string }

interface OddsTableProps {
  odds: EventOdds[];
  /** By FIDE ID; a place that nobody has yet is not in it. */
  players: Record<number, OddsPlayer>;
  /** Address of the event. */
  base: string;
  /** Places the "Top" column counts. */
  top: number;
  played: boolean;
  match?: boolean;
  /** The odds as they stand, while `odds` are those of a scenario. */
  before?: EventOdds[];
  /** Beside the builder there is less room. */
  narrow?: boolean;
}

export function OddsTable({ odds, players, base, top, played, match = false, before, narrow = false }: OddsTableProps) {
  const was = new Map(before?.map(o => [o.fideId, o.pTitle]));
  const bar = narrow ? 4 : 3;
  const max = Math.max(0.5, odds[0]?.pTitle ?? 0);
  return (
    <Table label="Chances to win">
      <THead>
        <Tr>
          <Th>Player</Th>
          <Th align="right" priority={2}>Rating</Th>
          {played && <Th align="right" priority={2}>Points</Th>}
          <Th align="right" priority={2}>Expected</Th>
          {!match && <Th align="right">Top {top}</Th>}
          <Th align="right" width={90}>{match ? 'Wins' : 'First'}</Th>
          {before && <Th align="right" width={84}>Change</Th>}
          <Th priority={bar} width={narrow ? '18%' : '24%'}><span className="sr-only">Chance as a bar</span></Th>
        </Tr>
      </THead>
      <TBody>
        {odds.map(o => {
          const p = players[o.fideId];
          if (!p && o.fideId > 0) return null;
          const from = was.get(o.fideId) ?? 0;
          const href = `${base}/players/${o.fideId}`;
          return (
            <Tr key={o.fideId} href={p && href}>
              {p ? <Td header lead={<Flag code={p.flag} decorative />}><Link href={href} prefetch={false}>{p.name}</Link></Td> : <Td header muted>To be announced</Td>}
              <Td align="right" priority={2} muted>{p?.rating ?? '–'}</Td>
              {played && <Td align="right" priority={2}>{p?.points ?? '0'}</Td>}
              <Td align="right" priority={2}>{o.points.toFixed(1)}</Td>
              {!match && <Td align="right">{formatPct(o.pTop, 0)}</Td>}
              <Td align="right" className="font-medium">{formatPct(o.pTitle, before ? 0 : 1)}</Td>
              {before && <Td align="right">{Math.abs(o.pTitle - from) >= WHAT_IF_NOISE ? <Delta value={o.pTitle} base={from} unit="pts" short /> : <span className="text-ink-3">–</span>}</Td>}
              <Td priority={bar}><Meter value={o.pTitle} max={max} /></Td>
            </Tr>
          );
        })}
      </TBody>
    </Table>
  );
}
