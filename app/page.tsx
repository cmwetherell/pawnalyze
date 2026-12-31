import { EventFeature } from '@/components/events/EventFeature';
import { CandidatesStory } from '@/components/home/CandidatesStory';
import { ElocatorStory } from '@/components/home/ElocatorStory';
import { Press } from '@/components/home/Press';
import { RecentResults } from '@/components/home/RecentResults';
import { Page } from '@/components/layout/Page';
import { PageHead } from '@/components/layout/PageHead';
import { WccFeature } from '@/components/wcc/WccFeature';
import { BlitzFeature } from '@/components/wrb/BlitzFeature';
import { getFeatured } from '@/lib/events/queries';

export default async function Home() {
  // An elite event that is near takes the first place; the World Blitz has it until then.
  const event = await getFeatured();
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
      <WccFeature as="section" />
      <RecentResults />
      <CandidatesStory />
      <ElocatorStory />
      <Press />
    </Page>
  );
}
