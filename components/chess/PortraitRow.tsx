import Link from 'next/link';
import type { ReactNode } from 'react';

import { Flag } from '@/components/ui/Flag';
import { Heading } from '@/components/ui/Heading';
import { Icon } from '@/components/ui/Icon';
import { Medal } from '@/components/ui/Medal';
import { Stat, type StatProps } from '@/components/ui/Stat';
import { goldLine } from '@/components/ui/styles';
import { fillClass, type Tone } from '@/lib/theme/tones';
import { cn } from '@/lib/utils';
import { Portrait } from './FaceOff';

export interface PortraitPlace {
  key: string | number;
  name: string;
  /** The whole place leads there. */
  href?: string;
  /** Federation code. */
  flag: string;
  /** Color of the field behind the portrait. */
  tone: Tone;
  /** Without one the flag stands in the field. */
  portrait?: { src: string; alt: string; /** Off for a whole photo, which then fills the field. */ cutout?: boolean };
  medal?: 1 | 2 | 3;
  champion?: boolean;
  stats: StatProps[];
  note?: ReactNode;
}

interface PortraitRowProps {
  places: PortraitPlace[];
  /** Names the list for assistive tech. */
  label: string;
  credit?: ReactNode;
  className?: string;
}

/** Three or four cut-out portraits on one rule, each on its own field, as in the face-off. Name and figures stand under them. */
export function PortraitRow({ places, label, credit, className }: PortraitRowProps) {
  const four = places.length > 3;
  return (
    <div className={className}>
      <ol aria-label={label} className={cn('grid gap-x-3 gap-y-8 md:gap-x-6', four ? 'grid-cols-2 md:grid-cols-4' : 'grid-cols-3')}>
        {places.map(p => (
          <li key={p.key} className="group/place relative min-w-0">
            {p.portrait ? (
              <Portrait {...p.portrait} cutout={p.portrait.cutout ?? true} field={fillClass[p.tone]} priority sizes={four ? '(min-width: 768px) 300px, 50vw' : '(min-width: 768px) 400px, 34vw'} />
            ) : (
              <div className="relative aspect-square md:aspect-[1/1.1]">
                <span className={cn('absolute inset-x-0 bottom-0 top-[13%] grid place-items-center', fillClass[p.tone])}><Flag code={p.flag} size="hero" decorative /></span>
              </div>
            )}
            <div className="border-t-2 border-rule pt-3">
              <div className="flex min-h-5 flex-wrap items-center gap-x-2 gap-y-1">
                {p.medal && <Medal rank={p.medal} size={28} />}
                {p.champion && <Icon name="crown" size={20} className="text-brand-mark" />}
                <Flag code={p.flag} title={p.name} size="xs" decorative />
              </div>
              <Heading level={3} style="h3" className="mt-2 text-balance">
                {p.href ? <Link href={p.href} className={cn('after:absolute after:inset-0 after:z-[1] group-hover/place:underline', goldLine)}>{p.name}</Link> : p.name}
              </Heading>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-3 md:gap-x-6">{p.stats.map((s, i) => <Stat key={i} size="sm" {...s} />)}</div>
              {p.note && <p className="mt-2 type-small text-ink-3">{p.note}</p>}
            </div>
          </li>
        ))}
      </ol>
      {credit && <div className="mt-6">{credit}</div>}
    </div>
  );
}
