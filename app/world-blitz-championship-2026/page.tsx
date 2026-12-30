import { BlitzPage } from '@/components/wrb/BlitzPage';
import { pageMeta } from '@/lib/meta';

export const metadata = pageMeta(
  'World Blitz Championship 2026: Results, Standings and Games',
  'Magnus Carlsen beat Ediz Gurel in the final of the 2026 World Blitz Championship in Istanbul. The knockout, final standings, every round, and how the title odds moved.',
  { path: '/world-blitz-championship-2026', image: 'site' },
);

export default function Page() {
  return <BlitzPage event="blitz-open" />;
}
