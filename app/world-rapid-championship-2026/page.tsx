import { RapidPage } from '@/components/wrb/RapidPage';
import { pageMeta } from '@/lib/meta';

export const metadata = pageMeta(
  'World Rapid Championship 2026: Pranav V Wins',
  'Pranav V won the 2026 World Rapid Championship in Istanbul ahead of Magnus Carlsen and Alexey Sarana. Final standings, how the race went, and the biggest upsets.',
  { path: '/world-rapid-championship-2026', image: 'site' },
);

export default function Page() {
  return <RapidPage event="rapid-open" />;
}
