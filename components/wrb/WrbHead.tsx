import type { ReactNode } from 'react';

import { PageHead } from '@/components/layout/PageHead';
import { Tag } from '@/components/ui/Tag';
import { TextLink } from '@/components/ui/TextLink';
import { VENUE, WRB_EVENTS } from '@/lib/wrb/config';
import type { WrbEvent } from '@/lib/wrb/types';

interface WrbHeadProps { event: WrbEvent; status: { text: string; live?: boolean; done?: boolean }; lead?: ReactNode; facts: string[] }

const PAIR: Record<WrbEvent, [WrbEvent, WrbEvent]> = {
  'rapid-open': ['rapid-open', 'rapid-women'], 'rapid-women': ['rapid-open', 'rapid-women'],
  'blitz-open': ['blitz-open', 'blitz-women'], 'blitz-women': ['blitz-open', 'blitz-women'],
};
const OTHER: Record<WrbEvent, WrbEvent> = { 'rapid-open': 'blitz-open', 'rapid-women': 'blitz-women', 'blitz-open': 'rapid-open', 'blitz-women': 'rapid-women' };

/** Title line of the four pages, with the way to the other three. */
export function WrbHead({ event, status, lead, facts }: WrbHeadProps) {
  const cfg = WRB_EVENTS[event];
  const other = WRB_EVENTS[OTHER[event]];
  return (
    <PageHead
      title={cfg.title}
      crumbs={[{ label: 'Simulations', href: '/simulations' }, { label: cfg.title }]}
      switcher={PAIR[event].map(e => ({ label: WRB_EVENTS[e].section === 'open' ? 'Open' : 'Women', href: WRB_EVENTS[e].href, active: e === event }))}
      status={<Tag tone={status.live ? 'live' : 'neutral'} icon={status.done ? 'check' : undefined}>{status.text}</Tag>}
      lead={lead} foldLead
      facts={[
        ...facts, `${VENUE}, ${cfg.timeControl}`,
        <TextLink key="other" tap href={other.href}>{other.kind === 'rapid' ? 'Rapid results' : 'Follow the blitz live'}</TextLink>,
        <TextLink key="cr" tap href={cfg.chessResults}>chess-results</TextLink>,
      ]}
    />
  );
}
