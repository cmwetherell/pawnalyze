import Link from 'next/link';

import { Portrait } from '@/components/chess/FaceOff';
import { PortraitRow } from '@/components/chess/PortraitRow';
import { Container } from '@/components/layout/Container';
import { Disclosure } from '@/components/ui/Disclosure';
import { Flag } from '@/components/ui/Flag';
import { PhotoCreditLine, PhotoCreditList } from '@/components/ui/PhotoCredit';
import { handmade } from '@/lib/events/photos';
import { favorites, type Progress } from '@/lib/events/progress';
import { eventHref } from '@/lib/events/queries';
import type { EventForecast, EventPhoto, EventRecord } from '@/lib/events/types';
import { formatPct } from '@/lib/format';
import { ordinal } from '@/lib/olympiad/odds';
import { fillClass, seriesTone } from '@/lib/theme/tones';
import { cn } from '@/lib/utils';
import { formatPoints, printName } from '@/lib/wrb/config';

export const FACES = 4;

export const photoOf = (record: EventRecord, id: number): EventPhoto | undefined => handmade(id) ?? record.photos[id];
export const photosOf = (record: EventRecord, ids: number[]) => ids.flatMap(id => photoOf(record, id) ?? []);

/** The likeliest winners; after the last round the first of the table. */
export const facesOf = (forecast: EventForecast | null, { over, table }: Progress): number[] => (over || !forecast ? table.map(s => s.fideId) : favorites(forecast).map(o => o.fideId)).slice(0, FACES);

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

/** Everyone else in a small event, each with a face. */
export function EventField({ record, progress, forecast, ids }: EventFacesProps & { ids: number[] }) {
  const chance = new Map(forecast?.odds.map(o => [o.fideId, o.pTitle]));
  const place = new Map(progress.table.map(s => [s.fideId, s]));
  return (
    <ul className="grid grid-cols-3 gap-x-3 gap-y-6 sm:grid-cols-4 md:gap-x-5 lg:grid-cols-5">
      {ids.flatMap((id, i) => {
        const s = place.get(id);
        if (!s) return [];
        const photo = photoOf(record, id);
        const field = fillClass[seriesTone((i + FACES) % 8)];
        const name = printName(s.player.name, s.player.fed);
        return [(
          <li key={id} className="group/place relative min-w-0">
            {photo ? <Portrait src={photo.src} alt={photo.alt} cutout={photo.cutout ?? false} field={field} sizes="(min-width: 1024px) 180px, 34vw" />
              : <div className="relative aspect-square md:aspect-[1/1.1]"><span className={cn('absolute inset-x-0 bottom-0 top-[13%] grid place-items-center', field)}><Flag code={s.player.fed} size="xl" decorative /></span></div>}
            <div className="border-t-2 border-rule pt-2 type-small">
              <Link href={`${eventHref(record.config.slug)}/players/${id}`} prefetch={false} className="font-medium text-ink after:absolute after:inset-0 group-hover/place:underline">{name}</Link>
              <p className="text-ink-2 tnum">{progress.over ? `${ordinal(s.rank)}, ${formatPoints(s.points) || '0'} points` : forecast ? `${formatPct(chance.get(id) ?? 0, 0)} to win` : `Rating ${s.player.rating}`}</p>
            </div>
          </li>
        )];
      })}
    </ul>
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
