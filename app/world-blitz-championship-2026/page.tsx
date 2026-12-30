import { BlitzPage } from '@/components/wrb/BlitzPage';
import { pageMeta } from '@/lib/meta';

export const metadata = pageMeta(
  'World Blitz Championship 2026 Live: Odds, Boards and Standings',
  'Follow the 2026 World Blitz Championship in Istanbul: live boards with evaluation and complexity, title odds after every round, standings and the knockout.',
  { path: '/world-blitz-championship-2026', image: 'site' },
);

export default function Page() {
  return <BlitzPage event="blitz-open" />;
}
