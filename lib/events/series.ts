/**
 * What the site knows about the elite events beforehand. The rule in ./eligibility finds events by their field; this file
 * adds what a broadcast does not say: events that always count, places at stake, formats that need new work, and fields
 * announced before Lichess lists the event. The recurring check adds to it; see docs/EVENTS.md.
 */
import type { EventConfig } from './types';

export interface Series {
  match: RegExp;
  /** Counts whatever the ratings. */
  always?: boolean;
  spots?: EventConfig['spots'];
  playoff?: boolean;
  /** Games of a match, where the broadcast does not say: open and women's. */
  games?: [number, number];
  /** Elite, but not to be published by itself, and why. */
  needsWork?: string;
}

const CANDIDATES = { n: 2, label: 'a place in the Candidates' };

export const SERIES: Series[] = [
  { match: /\bgrand swiss\b/i, always: true, spots: CANDIDATES, playoff: false },
  { match: /\bcandidates\b/i, always: true, playoff: true },
  { match: /\bwomen'?s? grand prix\b/i, always: true, playoff: false },
  { match: /\bworld (rapid|blitz)\b|\bworld rapid (&|and) blitz\b/i, always: true, needsWork: 'a Swiss with a knockout, see lib/wrb' },
  // A match for the title publishes itself (see classify); what is left under these names is a knockout.
  { match: /\bworld (cup|(chess )?championship)\b/i, always: true, needsWork: 'a knockout', games: [14, 12] },
  { match: /\bnorway chess\b/i, always: true, needsWork: 'its own scoring, with an armageddon game after each draw' },
  { match: /\b(grand chess tour|gct|saint louis rapid|st\.? louis rapid|super rapid)\b.*\b(rapid|blitz)\b/i, needsWork: 'rapid and blitz add up to one table' },
];

/** An event with a field that was announced before its broadcast was listed. */
export interface Announced {
  config: Omit<EventConfig, 'tourId' | 'winner'>;
  /** The name of its broadcast on Lichess, once there is one. */
  tour: RegExp;
  field: { fideId: number; name: string; fed: string; rating: number }[];
}

const player = (fideId: number, name: string, fed: string, rating: number) => ({ fideId, name, fed, rating });

/** tatasteelchess.in, "Players", read 2026-12-31; FIDE IDs and ratings from Lichess: rapid, blitz. */
const INDIA_OPEN: [number, string, string, number, number][] = [
  [35009192, 'Erigaisi Arjun', 'IND', 2741, 2788], [4168119, 'Nepomniachtchi, Ian', 'RUS', 2731, 2734], [25092340, 'Nihal Sarin', 'IND', 2712, 2721], [5000017, 'Anand, Viswanathan', 'IND', 2694, 2706],
  [2093596, 'Niemann, Hans Moke', 'USA', 2694, 2712], [24126055, 'Dubov, Daniil', 'RUS', 2677, 2779], [5072786, 'Aravindh, Chithambaram VR.', 'IND', 2612, 2562], [13413937, 'Suleymanli, Aydin', 'AZE', 2581, 2566],
  [35028600, 'Pranesh M', 'IND', 2552, 2589], [20000197, 'Oro, Faustino', 'ARG', 2538, 2561],
];
const INDIA_WOMEN: [number, string, string, number, number][] = [
  [4147103, 'Goryachkina, Aleksandra', 'FID', 2492, 2469], [5015197, 'Dronavalli, Harika', 'IND', 2449, 2355], [4264312, 'Tsolakidou, Stavroula', 'GRE', 2419, 2421], [14109336, 'Lagno, Kateryna', 'RUS', 2412, 2429],
  [1058401, 'Roebers, Eline', 'NED', 2380, 2403], [2090732, 'Yip, Carissa', 'USA', 2363, 2302], [2915138, 'Salimova, Nurgyul', 'BUL', 2321, 2414], [25050389, 'Vantika Agrawal', 'IND', 2318, 2330], [35061887, 'Savitha Shri B', 'IND', 2305, 2231],
];
/** Humpy plays the blitz only, Rakshitta the rapid only. */
const HUMPY: (typeof INDIA_WOMEN)[number] = [5008123, 'Koneru, Humpy', 'IND', 2431, 2386];
const RAKSHITTA: (typeof INDIA_WOMEN)[number] = [25073230, 'Rakshitta Ravi', 'IND', 2133, 2229];

/** Four events with a title each: rapid and blitz are not added up in Kolkata. */
const india = (section: 'open' | 'women', clock: 'rapid' | 'blitz', field: typeof INDIA_OPEN): Announced => {
  const [women, rapid] = [section === 'women', clock === 'rapid'];
  return {
    tour: new RegExp(`^Tata Steel (Chess )?India\\b.*\\b2027\\s*\\|\\s*${clock} ${women ? 'women' : '(men|open)'}$`, 'i'),
    config: {
      slug: `tata-steel-india-${women ? 'womens-' : ''}${clock}-2027`, name: `Tata Steel India ${women ? 'Women’s ' : ''}${rapid ? 'Rapid' : 'Blitz'} 2027`, section, kind: 'round-robin', cycles: rapid ? 1 : 2, rounds: rapid ? 9 : 18, size: 10, clock,
      timeControl: rapid ? '15 min + 10 sec / move' : '3 min + 2 sec / move', location: 'Kolkata, India', website: 'https://tatasteelchess.in',
      startsAt: rapid ? '2027-01-07T08:30:00.000Z' : '2027-01-09T09:30:00.000Z', endsAt: rapid ? '2027-01-08T13:00:00.000Z' : '2027-01-10T13:00:00.000Z', spots: null, playoff: true,
    },
    field: field.map(([id, name, fed, r, b]) => player(id, name, fed, rapid ? r : b)),
  };
};

export const ANNOUNCED: Announced[] = [
  india('open', 'rapid', INDIA_OPEN), india('women', 'rapid', [...INDIA_WOMEN, RAKSHITTA]), india('open', 'blitz', INDIA_OPEN), india('women', 'blitz', [...INDIA_WOMEN, HUMPY]),
  {
    tour: /^Tata Steel Chess 2027\s*\|\s*Masters$/i,
    config: {
      slug: 'tata-steel-masters-2027', name: 'Tata Steel Masters 2027', section: 'open', kind: 'round-robin', cycles: 1, rounds: 13, size: 14, clock: 'classical',
      timeControl: '120 minutes for 40 moves, then 30 minutes plus 30 seconds a move', location: 'Wijk aan Zee, Netherlands', website: 'https://tatasteelchess.com',
      startsAt: '2027-01-16T13:00:00.000Z', endsAt: '2027-01-31T17:00:00.000Z', spots: null, playoff: true,
    },
    // chessbase.com, "Tata Steel Chess 2027 lineup", read 2026-12-31; FIDE IDs from Lichess.
    field: [
      player(5202213, 'So, Wesley', 'USA', 2757), player(24116068, 'Giri, Anish', 'NED', 2756), player(14204118, 'Abdusattorov, Nodirbek', 'UZB', 2751),
      player(12940690, 'Keymer, Vincent', 'GER', 2750), player(35009192, 'Erigaisi Arjun', 'IND', 2724), player(1039784, 'Van Foreest, Jorden', 'NED', 2722),
      player(13300474, 'Aronian, Levon', 'USA', 2720), player(12521213, 'Tabatabaei, M. Amin', 'IRI', 2720), player(44599790, 'Erdogmus, Yagiz Kaan', 'TUR', 2719),
      player(2093596, 'Niemann, Hans Moke', 'USA', 2712), player(25092340, 'Nihal, Sarin', 'IND', 2711), player(12539929, 'Maghsoodloo, Parham', 'IRI', 2705),
      player(12923044, 'Svane, Frederik', 'GER', 2657), player(30953499, 'Woodward, Andy', 'USA', 2635),
    ],
  },
  {
    tour: /^Prague International Chess Festival 2027\s*\|\s*Masters$/i,
    config: {
      slug: 'prague-masters-2027', name: 'Prague Masters 2027', section: 'open', kind: 'round-robin', cycles: 1, rounds: 9, size: 10, clock: 'classical',
      timeControl: '90 min / 40 moves + 30 min + 30 sec / move', location: 'Prague, Czechia', website: 'https://praguechessfestival.com/en/2027',
      startsAt: '2027-02-17T14:15:00.000Z', endsAt: '2027-02-26T15:00:00.000Z', spots: null, playoff: true,
    },
    // praguechessfestival.com/en/2027, read 2026-12-31: four places are still "to be announced". Dates from its regulations.
    field: [
      player(1039784, 'Van Foreest, Jorden', 'NED', 2722), player(13300474, 'Aronian, Levon', 'USA', 2720), player(44599790, 'Erdogmus, Yagiz Kaan', 'TUR', 2719),
      player(25092340, 'Nihal, Sarin', 'IND', 2711), player(309095, 'Navara, David', 'CZE', 2611), player(23718293, 'Finek, Vaclav', 'CZE', 2594),
    ],
  },
];

/** What a broadcast cannot say, by slug: the winner of a playoff, or a wrong guess put right. */
export const OVERRIDES: Record<string, Partial<EventConfig>> = {};

/**
 * Players who left, by slug, confirmed by the organizer. `after` is the last round they played: 0 before the event, with
 * `in` for the replacement; null for someone who is still playing whatever Lichess shows.
 */
export const WITHDRAWN: Record<string, { fideId: number; after: number | null; in?: Announced['field'][number] }[]> = {};

/** Changes with every edit of the announced events, so that a new one gets its page right after the deployment. */
export const announcedKey = (): string => JSON.stringify([ANNOUNCED.map(a => [a.config, a.field.map(f => f.fideId)]), WITHDRAWN, OVERRIDES]);
