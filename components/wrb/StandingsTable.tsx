import Link from 'next/link';

import { Disclosure } from '@/components/ui/Disclosure';
import { Flag } from '@/components/ui/Flag';
import { Medal } from '@/components/ui/Medal';
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';
import { formatPoints, printName } from '@/lib/wrb/config';
import type { Standing } from '@/lib/wrb/standings';

interface StandingsTableProps {
  /** Address of the event; its players are under it. */
  base: string;
  rows: Standing[];
  label: string;
  /** Shown at once; the rest opens. */
  first: number;
  /** Medals on the first three: the event is over. */
  medals?: boolean;
  /** A stronger ground for the places that go on to the knockout. */
  qualify?: number;
  /** Heading of the tiebreak column. */
  tiebreak?: string;
  /** Players who left the event. */
  out?: Set<number>;
  /** Those of them whose results do not count: at the foot, without a place. */
  uncounted?: Set<number>;
}

function Body({ base, rows, label, medals, qualify = 0, tiebreak = 'Buchholz', out, uncounted }: Omit<StandingsTableProps, 'first'>) {
  const rated = rows.some(r => r.player.performance);
  return (
    <Table label={label} density="compact">
      <THead>
        <Tr>
          <Th width={44}><span className="sr-only">Rank</span></Th>
          <Th>Player</Th>
          <Th align="right" priority={2}>Rating</Th>
          <Th align="right">Points</Th>
          <Th align="right" priority={2}>{tiebreak}</Th>
          {rated && <Th align="right" priority={3}>Performance</Th>}
        </Tr>
      </THead>
      <TBody>
        {rows.map(r => (
          <Tr key={r.fideId} href={`${base}/players/${r.fideId}`} tint={r.rank <= qualify ? 'surface' : undefined}>
            <Td muted={!medals || r.rank > 3}>{medals && r.rank <= 3 ? <Medal rank={r.rank as 1 | 2 | 3} /> : uncounted?.has(r.fideId) ? '–' : r.rank}</Td>
            <Td header grow lead={<Flag code={r.player.fed} decorative />} meta={[r.player.title, uncounted?.has(r.fideId) ? 'left, results do not count' : out?.has(r.fideId) ? 'left' : null].filter(Boolean).join(', ') || undefined}>
              <Link href={`${base}/players/${r.fideId}`} prefetch={false}>{printName(r.player.name, r.player.fed)}</Link>
            </Td>
            <Td align="right" priority={2}>{r.player.rating}</Td>
            <Td align="right" className="font-medium">{formatPoints(r.points)}</Td>
            <Td align="right" priority={2} muted>{uncounted?.has(r.fideId) ? '–' : r.buchholzCut1.toFixed(1)}</Td>
            {rated && <Td align="right" priority={3}>{r.player.performance ?? '–'}</Td>}
          </Tr>
        ))}
      </TBody>
    </Table>
  );
}

export function StandingsTable({ rows, first, label, ...rest }: StandingsTableProps) {
  return (
    <>
      <Body rows={rows.slice(0, first)} label={label} {...rest} />
      {rows.length > first && (
        <Disclosure className="mt-4" summary={`Places ${first + 1} to ${rows.length}`}>
          <Body rows={rows.slice(first)} label={`${label}, places ${first + 1} to ${rows.length}`} {...rest} />
        </Disclosure>
      )}
    </>
  );
}
