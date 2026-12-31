import type { EventTable } from './simulations';

/** A finished event outside the Olympiad tables: what the home page and the simulations index say about it. */
export interface Tournament {
  name: string;
  href: string;
  description: string;
  format: string;
  /** `key` is the name in the simulation tables, `flag` a federation code. */
  winner: { name: string; key?: string; flag: string };
  /** Its last day, for the order of the lists. */
  endedAt: string;
  /** Chance of the winner before round 1, where no table holds it: from scripts/events/before.mts. */
  before?: number;
  /** Its simulations, where a page needs them. */
  table?: EventTable;
}

export const CANDIDATES_2026: Tournament = {
  name: '2026 Candidates Tournament',
  href: '/simulations/candidates-2026',
  description: 'Determined Gukesh D’s challenger for the 2026 World Chess Championship.',
  format: '8-player double round-robin',
  winner: { name: 'Javokhir Sindarov', key: 'Sindarov, Javokhir', flag: 'UZB' },
  endedAt: '2026-04-15',
  table: 'candidates_2026',
};

export const WOMENS_CANDIDATES_2026: Tournament = {
  name: '2026 Women’s Candidates Tournament',
  href: '/simulations/womens-candidates-2026',
  description: 'Determined Ju Wenjun’s challenger for the Women’s World Chess Championship.',
  format: '8-player double round-robin',
  winner: { name: 'Vaishali Rameshbabu', key: 'Rameshbabu, Vaishali', flag: 'IND' },
  endedAt: '2026-04-15',
  table: 'womens_candidates_2026',
};

export const WORLD_RAPID_2026: Tournament = {
  name: 'World Rapid Championship 2026',
  href: '/world-rapid-championship-2026',
  description: 'Pranav V finished half a point ahead of Magnus Carlsen and Alexey Sarana in Istanbul.',
  format: '13-round Swiss',
  winner: { name: 'Pranav V', flag: 'IND' },
  endedAt: '2026-12-28',
  before: 0.0031,
};

export const WORLD_BLITZ_2026: Tournament = {
  name: 'World Blitz Championship 2026',
  href: '/world-blitz-championship-2026',
  description: 'Magnus Carlsen beat Ediz Gurel 2½–½ in the final in Istanbul.',
  format: '19-round Swiss and a knockout',
  winner: { name: 'Magnus Carlsen', flag: 'NOR' },
  endedAt: '2026-12-30T18:00:00Z',
};

export const WORLD_CHAMPIONSHIP_2026: Tournament = {
  name: 'World Chess Championship 2026',
  href: '/world-chess-championship-2026',
  description: 'Javokhir Sindarov beat Gukesh D 7½–5½ in Geneva.',
  format: '14-game match',
  winner: { name: 'Javokhir Sindarov', flag: 'UZB' },
  endedAt: '2026-12-10',
};

export const WOMENS_WORLD_RAPID_2026: Tournament = {
  name: 'Women’s World Rapid Championship 2026',
  href: '/womens-world-rapid-championship-2026',
  description: 'Lei Tingjie finished half a point ahead of Kateryna Lagno in Istanbul.',
  format: '11-round Swiss',
  winner: { name: 'Lei Tingjie', flag: 'CHN' },
  endedAt: '2026-12-28',
};

export const WOMENS_WORLD_BLITZ_2026: Tournament = {
  name: 'Women’s World Blitz Championship 2026',
  href: '/womens-world-blitz-championship-2026',
  description: 'Zhu Jiner beat Sivanandan 3–1 in the final in Istanbul.',
  format: '15-round Swiss and a knockout',
  winner: { name: 'Zhu Jiner', flag: 'CHN' },
  endedAt: '2026-12-30T18:00:00Z',
};

/** Every finished event with a page of its own, in any order. The Olympiads read their results from their own tables. */
export const FINISHED: Tournament[] = [
  WORLD_BLITZ_2026, WOMENS_WORLD_BLITZ_2026, WORLD_RAPID_2026, WOMENS_WORLD_RAPID_2026, WORLD_CHAMPIONSHIP_2026, CANDIDATES_2026, WOMENS_CANDIDATES_2026,
  {
    name: 'FIDE World Championship 2024',
    href: '/simulations/fide-world-championship-singapore-2024',
    description: 'Gukesh D challenged reigning champion Ding Liren and took the title.',
    format: '14 classical games',
    winner: { name: 'Gukesh D', flag: 'IND' },
    endedAt: '2024-12-12',
  },
  {
    name: 'Chess Olympiad Budapest 2024',
    href: '/simulations/chess-olympiad-budapest-2024',
    description: 'Countries battle it out 4v4 to find the best chess nation.',
    format: '11 rounds of 4v4',
    winner: { name: 'India', flag: 'IND' },
    endedAt: '2024-09-22',
  },
  {
    name: '2024 Candidates Tournament',
    href: '/simulations/candidates-2024',
    description: 'The Candidates Tournament to determine the challenger for the World Chess Championship.',
    format: '8-player double round-robin',
    winner: { name: 'Gukesh D', flag: 'IND' },
    endedAt: '2024-04-21',
  },
  {
    name: '2024 Women’s Candidates',
    href: '/simulations/womens-candidates-2024',
    description: 'The Women’s Candidates Tournament to determine the challenger for the Women’s World Chess Championship.',
    format: '8-player double round-robin',
    winner: { name: 'Tan Zhongyi', flag: 'CHN' },
    endedAt: '2024-04-21',
  },
];

/** "Sindarov, Javokhir" to "Javokhir Sindarov". Family-name-first names ("Tan, Zhongyi") are written that way round in print. */
const FAMILY_FIRST = new Set(['CHN']);
export function personName(stored: string, flag?: string): string {
  const [family, given] = stored.split(',').map(s => s.trim());
  if (!given) return family;
  return flag && FAMILY_FIRST.has(flag) ? `${family} ${given}` : `${given} ${family}`;
}
