import type { ReactNode } from 'react';

import { FaceOff, type FaceOffSide } from '@/components/chess/FaceOff';
import { PhotoCreditLine } from '@/components/ui/PhotoCredit';
import { forecastLabel, type Progress } from '@/lib/events/progress';
import type { EventForecast, EventRecord } from '@/lib/events/types';
import { familyName, formatPoints, printName } from '@/lib/wrb/config';
import { EventFaces, photoOf, photosOf } from './EventFaces';

interface MatchFacesProps { record: EventRecord; progress: Progress; forecast: EventForecast | null; variant: 'hero' | 'feature'; actions?: ReactNode }

/** The two players of a match face to face, with the score and the chances. */
export function MatchFaces({ record, progress, forecast, variant, actions }: MatchFacesProps) {
  const { config, players } = record;
  const { done, over, table, winner } = progress;
  // The higher rated on the left, all through the match.
  const [a, b] = [...players].sort((x, y) => y.rating - x.rating || x.fideId - y.fideId);
  const photos = [a, b].map(p => p && photoOf(record, p.fideId));
  if (!a || !b || !photos[0] || !photos[1]) return <EventFaces record={record} progress={progress} forecast={forecast} />;
  const points = (id: number) => formatPoints(table.find(s => s.fideId === id)?.points ?? 0) || '0';
  const side = (p: typeof a, i: 0 | 1): FaceOffSide => ({
    id: i === 0 ? 1 : 2, name: familyName(p.name), role: p.fed, isChampion: false, rating: p.rating, flag: p.fed,
    portrait: { src: photos[i]?.src ?? '', alt: photos[i]?.alt ?? '', cutout: photos[i]?.cutout ?? false },
  });
  const champion = [a, b].find(p => p.fideId === winner);
  const loser = champion === a ? b : a;
  return (
    <FaceOff
      variant={variant} sides={[side(a, 0), side(b, 1)]} actions={actions}
      p1={over || !forecast ? null : forecast.odds.find(o => o.fideId === a.fideId)?.pTitle ?? null}
      score={`${points(a.fideId)}–${points(b.fideId)}`} scoreLabel={over ? 'final score' : done > 0 ? `after game ${done} of ${config.rounds}` : `${config.rounds} games`}
      champion={champion ? { name: printName(champion.name, champion.fed), line: points(champion.fideId) === points(loser.fideId) ? `Won the playoff after ${done} games.` : `Won ${points(champion.fideId)}–${points(loser.fideId)} after ${done} games.` } : null}
      notes={over || !forecast ? undefined : [`${forecastLabel(forecast.seq, done, 'match')}, ${forecast.sims.toLocaleString('en-US')} simulations.`, null]}
      credit={<PhotoCreditLine photos={photosOf(record, [a.fideId, b.fideId])} changes="Black and white, cropped, some with the background removed" />}
    />
  );
}
