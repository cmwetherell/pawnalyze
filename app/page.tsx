import type { Metadata } from 'next';

import { EventFeature } from '@/components/events/EventFeature';
import { ElocatorStory } from '@/components/home/ElocatorStory';
import { OddsStory } from '@/components/home/OddsStory';
import { Press } from '@/components/home/Press';
import { RecentResults } from '@/components/home/RecentResults';
import { Page } from '@/components/layout/Page';
import { PageHead } from '@/components/layout/PageHead';
import { BlitzFeature } from '@/components/wrb/BlitzFeature';
import { getEvent } from '@/lib/events/queries';
import { BLITZ, getHomePick } from '@/lib/home/queries';

/** Here and not in the layout: every page without its own address, such as "not found", would take it over. */
export const metadata: Metadata = { alternates: { canonical: '/' } };

export default async function Home() {
  const { top, results, story } = await getHomePick();
  const event = top !== null && top !== BLITZ ? await getEvent(top) : null;
  return (
    <Page kind="landing">
      <div className="lg:min-h-hero">
        <PageHead
          size="mega" enter
          title="Forecasts for championship chess"
          lead="Exact match odds, tournament simulations you can steer, and a complexity score for any position."
        />
        {event ? <EventFeature data={event} /> : <BlitzFeature />}
      </div>
      <RecentResults ids={results} />
      {story && <OddsStory id={story} />}
      <ElocatorStory />
      <Press />
    </Page>
  );
}
