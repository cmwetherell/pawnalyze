import { Container } from '@/components/layout/Container';
import { Disclosure } from '@/components/ui/Disclosure';
import { PhotoCreditLine, PhotoCreditList } from '@/components/ui/PhotoCredit';
import { WRB_PHOTOS } from '@/lib/wrb/photos';

const photosOf = (ids: number[]) => ids.flatMap(id => (WRB_PHOTOS[id] ? [WRB_PHOTOS[id]] : []));

/** Under the portraits: who took them, and what was changed. */
export function WrbPhotoLine({ ids }: { ids: number[] }) {
  const photos = photosOf(ids);
  return photos.length > 0 ? <PhotoCreditLine photos={photos} changes="Backgrounds removed, black and white" /> : null;
}

/** Title, author, source, license and changes in full, at the end of the page. */
export function WrbPhotoCredits({ ids }: { ids: number[] }) {
  const photos = photosOf(ids);
  if (photos.length === 0) return null;
  return (
    <Container className="mb-12">
      <Disclosure id="photo-credits" variant="row" summary="Photo credits" className="border-t"><PhotoCreditList credits={photos} /></Disclosure>
    </Container>
  );
}
