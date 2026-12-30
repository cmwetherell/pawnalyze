import { PortraitRow } from '@/components/chess/PortraitRow';
import { formatPct } from '@/lib/format';
import { seriesTone } from '@/lib/theme/tones';
import { KNOCKOUT_SIZE, formatPoints, playerHref, printName } from '@/lib/wrb/config';
import { WRB_PHOTOS } from '@/lib/wrb/photos';
import type { KnockoutMatch, Standing } from '@/lib/wrb/standings';
import type { OddsPoint, WrbEvent, WrbPlayer } from '@/lib/wrb/types';
import { WrbPhotoLine } from './WrbPhotoCredits';

/** The four likeliest to win; after the final the champion, the runner-up and the beaten semifinalists. */
export function contenderIds(odds: OddsPoint[], matches: KnockoutMatch[], winnerId: number | null): number[] {
  if (winnerId === null) return odds.slice(0, KNOCKOUT_SIZE).map(o => o.fideId);
  const ko = [...matches].sort((a, b) => (a.stage === 'final' ? 0 : 1) - (b.stage === 'final' ? 0 : 1)).flatMap(m => m.players);
  return [...new Set([winnerId, ...ko])].slice(0, KNOCKOUT_SIZE);
}

interface ContendersRowProps { event: WrbEvent; ids: number[]; odds: OddsPoint[]; table: Standing[]; byId: Map<number, WrbPlayer>; winnerId: number | null }

/** The faces of the fight for the title. Colors follow the chart of the odds. */
export function ContendersRow({ event, ids, odds, table, byId, winnerId }: ContendersRowProps) {
  const chance = new Map(odds.map(o => [o.fideId, o.pTitle]));
  const place = new Map(table.map(s => [s.fideId, s]));
  return (
    <PortraitRow
      label={winnerId !== null ? 'The final four' : 'Title favorites'} credit={<WrbPhotoLine ids={ids} />}
      places={ids.flatMap((id, i) => {
        const p = byId.get(id);
        const s = place.get(id);
        return p ? [{
          key: id, href: playerHref(event, id), name: printName(p.name, p.fed), flag: p.fed, tone: seriesTone(i), portrait: WRB_PHOTOS[id], champion: id === winnerId,
          stats: [
            ...(winnerId === null ? [{ label: 'Title', value: formatPct(chance.get(id) ?? 0, 0) }] : []),
            ...(s ? [{ label: winnerId === null ? 'Points' : 'Points in the Swiss', value: formatPoints(s.points) }] : []),
          ],
        }] : [];
      })}
    />
  );
}
