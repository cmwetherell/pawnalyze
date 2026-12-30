import { BlitzPage } from '@/components/wrb/BlitzPage';
import { pageMeta } from '@/lib/meta';

export const metadata = pageMeta(
  'Women’s World Blitz Championship 2026: Results, Standings and Games',
  'Zhu Jiner beat Bodhana Sivanandan in the final of the 2026 Women’s World Blitz Championship in Istanbul. The knockout, final standings, every round, and how the title odds moved.',
  { path: '/womens-world-blitz-championship-2026', image: 'site' },
);

export default function Page() {
  return <BlitzPage event="blitz-women" />;
}
