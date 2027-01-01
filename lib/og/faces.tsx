import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { ReactNode } from 'react';

import { handmade } from '@/lib/events/photos';
import type { EventPhoto } from '@/lib/events/types';
import { familyName, printName } from '@/lib/wrb/config';
import { OgFlag, OgFrame, OgMedal, OgSplit, clip, ogColor, ogDisplay } from './kit';

/** Cards with the players' faces: the favorites or the podium side by side, or two players face to face. */

// ---- Photos

/** A picture the card can draw, with what its credit has to say. */
export interface OgPhoto { uri: string; cutout: boolean; author: string; license: string }
export type OgPhotos = Map<number, OgPhoto>;

const credited = ({ author, license }: EventPhoto) => ({ author: author.split(' (')[0], license: license.split(' (')[0] });

/** The cut-out as a PNG, because Satori reads no WebP. scripts/events/cutout.py writes one beside every cut-out. */
function cutoutOf(fideId: number): OgPhoto | null {
  const photo = handmade(fideId);
  if (!photo) return null;
  try {
    const file = path.basename(photo.src).replace(/\.webp$/, '-og.png');
    const png = readFileSync(path.join(process.cwd(), 'public', 'players', 'wrb', file));
    return { uri: `data:image/png;base64,${png.toString('base64')}`, cutout: true, ...credited(photo) };
  } catch {
    return null;
  }
}

async function fromCommons(photo: EventPhoto): Promise<OgPhoto> {
  const res = await fetch(photo.src, { headers: { 'User-Agent': 'chess-event-photos/1.0' }, signal: AbortSignal.timeout(8_000) });
  const type = res.headers.get('content-type') ?? '';
  if (!res.ok || !/^image\/(jpeg|png)/.test(type)) throw new Error(`HTTP ${res.status} ${type}`);
  return { uri: `data:${type};base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`, cutout: false, ...credited(photo) };
}

/** Photos for a card: cut-outs from this site, else those the event has from Commons. `missed` is called when one could not be read. */
export async function ogPhotos(ids: number[], stored: Record<string, EventPhoto> = {}, missed?: () => void): Promise<OgPhotos> {
  const out: OgPhotos = new Map();
  await Promise.all(ids.map(async id => {
    try {
      const photo = cutoutOf(id) ?? (stored[id] && !handmade(id) ? await fromCommons(stored[id]) : null);
      if (photo) out.set(id, photo);
    } catch (err) {
      console.error(`[og] photo of ${id}: ${err instanceof Error ? err.message : err}`);
      missed?.();
    }
  }));
  return out;
}

function Credit({ photos }: { photos: OgPhoto[] }) {
  if (photos.length === 0) return null;
  const by = [...new Set(photos.map(p => `${p.author}, ${p.license}`))].join('; ');
  return <span style={{ width: 900, fontSize: 15, lineHeight: 1.25 }}>{`Photos: ${by}. ${photos.some(p => p.cutout) ? 'Cropped, cut out' : 'Cropped'}, black and white.`}</span>;
}

// ---- Parts

export interface OgFace {
  fideId: number;
  name: string;
  fed: string;
  /** The big figure: a chance, points or a rating. */
  value: string;
  unit?: string;
  /** A line under it. */
  note?: string;
  rank?: 1 | 2 | 3;
}

const FIELDS = [ogColor['series-1'], ogColor['series-2'], ogColor['series-3'], ogColor['series-4']];
const WIDTH = 1088;
const GAP = 24;
/** A column of four, also when there are fewer: wider ones would cut the faces off. */
const COLUMN = (WIDTH - 3 * GAP) / 4;

/** As on the pages: the field starts 13% down, and a cut-out breaks out of its top edge. */
function Picture({ photo, fed, field, width, height }: { photo: OgPhoto | undefined; fed: string; field: string; width: number; height: number }) {
  const top = Math.round(height * 0.13);
  const flag = Math.round(height * 0.36);
  return (
    <div style={{ display: 'flex', position: 'relative', width, height, flexShrink: 0, overflow: 'hidden' }}>
      <div style={{ display: 'flex', position: 'absolute', left: 0, right: 0, bottom: 0, top, background: field, alignItems: 'center', justifyContent: 'center' }}>
        {!photo && <OgFlag code={fed} height={flag} />}
      </div>
      {photo?.cutout && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo.uri} alt="" width={width} height={Math.round((width * 948) / 704)} style={{ position: 'absolute', left: 0, top: 0 }} />
      )}
      {photo && !photo.cutout && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo.uri} alt="" width={width - 6} height={height - top - 6} style={{ position: 'absolute', left: 3, top: top + 3, objectFit: 'cover', objectPosition: '50% 0%', filter: 'grayscale(1)' }} />
      )}
    </div>
  );
}

const Title = ({ children }: { children: string }) => <div style={{ display: 'flex', ...ogDisplay(children.length > 44 ? 40 : 48) }}>{clip(children, 56)}</div>;

const Value = ({ value, unit, size }: { value: string; unit?: string; size: number }) => (
  <div style={{ display: 'flex', alignItems: 'baseline', ...ogDisplay(size, { lineHeight: 1 }) }}>
    <span>{value}</span>
    {unit && <span style={{ fontFamily: 'Hanken Grotesk', fontSize: 24, letterSpacing: 0, marginLeft: 8, color: ogColor['ink-2'] }}>{unit}</span>}
  </div>
);

interface CardProps { title: string; stage?: ReactNode; stageNote?: ReactNode; photos: OgPhotos }

/** Up to four players side by side, each with one big figure. */
export function OgFacesCard({ title, stage, stageNote, photos, faces }: CardProps & { faces: OgFace[] }) {
  const width = COLUMN;
  const noted = faces.some(f => f.note);
  const names = faces.map(f => printName(f.name, f.fed));
  // A bold letter is a little over half as wide as it is high. All names in one size.
  const longest = Math.max(...names.map(n => n.length));
  const size = Math.max(21, Math.min(28, Math.floor(width / (longest * 0.54))));
  return (
    <OgFrame stage={stage} stageNote={stageNote} footer={<Credit photos={faces.flatMap(f => photos.get(f.fideId) ?? [])} />}>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <Title>{title}</Title>
        <div style={{ display: 'flex', gap: GAP, marginTop: 10 }}>
          {faces.map((f, i) => (
            <div key={f.fideId} style={{ display: 'flex', flexDirection: 'column', width }}>
              <Picture photo={photos.get(f.fideId)} fed={f.fed} field={FIELDS[i % FIELDS.length]} width={width} height={noted ? 204 : 228} />
              <div style={{ display: 'flex', alignItems: 'center', borderTop: `2px solid ${ogColor.rule}`, paddingTop: 10, fontSize: size, lineHeight: 1.2, fontWeight: 600, whiteSpace: 'nowrap' }}>
                {names[i].length * size * 0.54 > width + 8 ? clip(familyName(f.name), 20) : names[i]}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
                <Value value={f.value} unit={f.unit} size={66} />
                {f.rank ? <OgMedal rank={f.rank} size={40} /> : photos.has(f.fideId) && f.fed !== 'FID' && <OgFlag code={f.fed} height={32} />}
              </div>
              {noted && <div style={{ display: 'flex', fontSize: 20, color: ogColor['ink-2'] }}>{f.note ?? ''}</div>}
            </div>
          ))}
        </div>
      </div>
    </OgFrame>
  );
}

interface DuelProps extends CardProps {
  sides: [OgFace, OgFace];
  /** The first player's chance, while it is open. */
  share: number | null;
  /** Between the two: the score. */
  score: string | null;
  /** Under the faces. */
  line?: string;
}

/** Two players face to face. */
export function OgDuelCard({ title, stage, stageNote, photos, sides, share, score, line }: DuelProps) {
  const picture = { width: 270, height: 300 };
  const fields = [ogColor['p1-field'], ogColor['p2-field']];
  const nameSize = sides.some(f => familyName(f.name).length > 11) ? 22 : 28;
  const side = (f: OgFace, right: boolean) => (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: right ? 'flex-end' : 'flex-start' }}>
      <div style={{ display: 'flex', flexDirection: right ? 'row-reverse' : 'row', alignItems: 'center', gap: 12 }}>
        <OgFlag code={f.fed} height={24} />
        <span style={{ fontSize: nameSize, fontWeight: 600 }}>{clip(familyName(f.name), 16)}</span>
      </div>
      {share !== null && <div style={{ display: 'flex', marginTop: 10, ...ogDisplay(88, { lineHeight: 1 }) }}>{f.value}</div>}
    </div>
  );
  return (
    <OgFrame stage={stage} stageNote={stageNote} footer={<Credit photos={sides.flatMap(f => photos.get(f.fideId) ?? [])} />}>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <Title>{title}</Title>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 28, borderBottom: `2px solid ${ogColor.rule}` }}>
          <Picture photo={photos.get(sides[0].fideId)} fed={sides[0].fed} field={fields[0]} {...picture} />
          <div style={{ display: 'flex', flexDirection: 'column', flex: 1, paddingBottom: 18 }}>
            {score && <div style={{ display: 'flex', justifyContent: 'center', marginBottom: share === null ? 28 : 18, ...ogDisplay(share === null ? 116 : 52, { lineHeight: 1 }) }}>{score}</div>}
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>{side(sides[0], false)}{side(sides[1], true)}</div>
          </div>
          <Picture photo={photos.get(sides[1].fideId)} fed={sides[1].fed} field={fields[1]} {...picture} />
        </div>
        {share !== null && <div style={{ display: 'flex', flexDirection: 'column', marginTop: 12 }}><OgSplit share={share} height={14} /></div>}
        {line && <div style={{ display: 'flex', marginTop: 10, fontSize: 24, color: ogColor['ink-2'] }}>{line}</div>}
      </div>
    </OgFrame>
  );
}
