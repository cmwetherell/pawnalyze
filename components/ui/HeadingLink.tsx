import Link from 'next/link';
import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';
import { Icon } from './Icon';
import { goldLine } from './styles';

/** A heading that leads to the page it names, with an arrow. 44px tall. */
export function HeadingLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <Link href={href} className={cn('group/link inline-flex min-h-tap items-center gap-3 hover:underline', goldLine, className)}>
      {children}
      <Icon name="arrow-right" size={20} className="shrink-0 text-ink transition-transform duration-in group-hover/link:translate-x-1" />
    </Link>
  );
}
