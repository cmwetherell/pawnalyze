import { PortraitRow } from '@/components/chess/PortraitRow';
import { Container } from '@/components/layout/Container';
import { Disclosure } from '@/components/ui/Disclosure';
import { PhotoCreditLine, PhotoCreditList } from '@/components/ui/PhotoCredit';
import { handmade } from '@/lib/events/photos';
import type { Progress } from '@/lib/events/progress';
import { eventHref } from '@/lib/events/queries';
import type { EventForecast, EventPhoto, EventRecord } from '@/lib/events/types';
import { formatPct } from '@/lib/format';
import { seriesTone } from '@/lib/theme/tones';
import { formatPoints, printName } from '@/lib/wrb/config';

export const FACES = 4;

const photoOf = (record: EventRecord, id: number): EventPhoto | undefined => handmade(id) ?? record.photos[id];
const photosOf = (record: EventRecord, ids: number[]) => ids.flatMap(id => photoOf(record, id) ?? []);

/** The likeliest winners; after the last round the first of the table. */
export const facesOf = (forecast: EventForecast | null, { over, table }: Progress): number[] => (over || !forecast ? table.map(s => s.fideId) : forecast.odds.map(o => o.fideId)).slice(0, FACES);

interface EventFacesProps { record: EventRecord; progress: Progress; forecast: EventForecast | null }

/** The faces of the fight for first place, with cut-outs where there are some and photos from Commons for the rest. */
export function EventFaces({ record, progress, forecast }: EventFacesProps) {
  const ids = facesOf(forecast, progress);
  const chance = new Map(forecast?.odds.map(o => [o.fideId, o]));
  const place = new Map(progress.table.map(s => [s.fideId, s]));
  const photos = photosOf(record, ids);
  return (
    <PortraitRow
      label={progress.over ? 'First in the final table' : 'Favorites'}
      credit={photos.length > 0 && <PhotoCreditLine photos={photos} changes="Black and white, cropped, some with the background removed" />}
      places={ids.flatMap((id, i) => {
        const s = place.get(id);
        if (!s) return [];
        const p = s.player;
        return [{
          key: id, href: `${eventHref(record.config.slug)}/players/${id}`, name: printName(p.name, p.fed), flag: p.fed, tone: seriesTone(i), portrait: photoOf(record, id), champion: id === progress.winner,
          stats: [
            ...(progress.over ? [] : [{ label: 'Wins it', value: formatPct(chance.get(id)?.pTitle ?? 0, 0) }]),
            progress.done > 0 ? { label: 'Points', value: formatPoints(s.points) || '0' } : { label: 'Rating', value: p.rating },
          ],
        }];
      })}
    />
  );
}

/** Title, author, source, license and changes in full, at the end of the page. */
export function EventPhotoCredits({ record, ids }: { record: EventRecord; ids: number[] }) {
  const photos = photosOf(record, ids);
  if (photos.length === 0) return null;
  return (
    <Container className="mb-12">
      <Disclosure id="photo-credits" variant="row" summary="Photo credits" className="border-t"><PhotoCreditList credits={photos} /></Disclosure>
    </Container>
  );
}
