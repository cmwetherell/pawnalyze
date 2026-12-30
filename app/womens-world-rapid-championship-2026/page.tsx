import { RapidPage } from '@/components/wrb/RapidPage';
import { pageMeta } from '@/lib/meta';

export const metadata = pageMeta(
  'Women’s World Rapid Championship 2026: Lei Tingjie Wins',
  'Lei Tingjie won the 2026 Women’s World Rapid Championship in Istanbul ahead of Kateryna Lagno and Mariya Muzychuk. Final standings, how the race went, and the biggest upsets.',
  { path: '/womens-world-rapid-championship-2026', image: 'site' },
);

export default function Page() {
  return <RapidPage event="rapid-women" />;
}
