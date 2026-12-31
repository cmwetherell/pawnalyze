import type { WrbEvent, WrbStage } from './types';

export interface TourConfig {
  /** Lichess broadcast. */
  id: string;
  stage: 'swiss' | 'knockout';
}

export interface WrbEventConfig {
  event: WrbEvent;
  kind: 'rapid' | 'blitz';
  section: 'open' | 'women';
  title: string;
  href: string;
  tours: TourConfig[];
  chessResults: string;
  rounds: number;
  timeControl: string;
}

const CR = 'https://chess-results.com';

export const WRB_EVENTS: Record<WrbEvent, WrbEventConfig> = {
  'rapid-open': {
    event: 'rapid-open', kind: 'rapid', section: 'open', title: 'World Rapid Championship 2026', href: '/world-rapid-championship-2026',
    tours: [{ id: 'wUgQa6Qd', stage: 'swiss' }, { id: 'TJVFnFcL', stage: 'swiss' }],
    chessResults: `${CR}/tnr1562607.aspx`, rounds: 13, timeControl: '15 minutes plus 10 seconds a move',
  },
  'rapid-women': {
    event: 'rapid-women', kind: 'rapid', section: 'women', title: 'Women’s World Rapid Championship 2026', href: '/womens-world-rapid-championship-2026',
    tours: [{ id: 'ZgU5O7qM', stage: 'swiss' }],
    chessResults: `${CR}/tnr1562611.aspx`, rounds: 11, timeControl: '15 minutes plus 10 seconds a move',
  },
  'blitz-open': {
    event: 'blitz-open', kind: 'blitz', section: 'open', title: 'World Blitz Championship 2026', href: '/world-blitz-championship-2026',
    tours: [{ id: '6IfWO9Z4', stage: 'swiss' }, { id: 'at3BwiaH', stage: 'swiss' }, { id: 'PVuyLaQd', stage: 'knockout' }],
    chessResults: `${CR}/tnr1562609.aspx`, rounds: 19, timeControl: '3 minutes plus 2 seconds a move',
  },
  'blitz-women': {
    event: 'blitz-women', kind: 'blitz', section: 'women', title: 'Women’s World Blitz Championship 2026', href: '/womens-world-blitz-championship-2026',
    tours: [{ id: 'rsPSCskS', stage: 'swiss' }, { id: 'ohoeQnUv', stage: 'knockout' }],
    chessResults: `${CR}/tnr1562612.aspx`, rounds: 15, timeControl: '3 minutes plus 2 seconds a move',
  },
};

export const playerHref = (event: WrbEvent, fideId: number) => `${WRB_EVENTS[event].href}/players/${fideId}`;

export const RAPID_EVENTS: WrbEvent[] = ['rapid-open', 'rapid-women'];
export const BLITZ_EVENTS: WrbEvent[] = ['blitz-open', 'blitz-women'];
export const wrbTag = (event: WrbEvent) => `wrb-2026-${event}`;

export const VENUE = 'Istanbul';
/** Knockout: four players, matches of four games, then one sudden-death game. */
export const KNOCKOUT_SIZE = 4;
export const KNOCKOUT_GAMES = 4;

/**
 * The sync does nothing after this moment, whatever the cron schedule says. The last final is due to end by 18:00 UTC on
 * the closing day; the hours after it are for late corrections.
 */
export const SYNC_ENDS_AT = '2026-12-31T06:00:00Z';

/** Number of a round that holds every game of its stage: Lichess can keep a whole knockout stage in one round. */
export const WHOLE_STAGE = 0;

/** "Round 14", "Semifinals", "Semifinals | Game 2", "Finals | Sudden Death" on Lichess. */
export function parseRoundName(name: string): { stage: WrbStage; number: number } | null {
  // The games of a match over many days are its rounds.
  const swiss = /^(?:Round|Game) (\d{1,2})$/i.exec(name.trim());
  if (swiss) return { stage: 'swiss', number: Number(swiss[1]) };
  const whole = /^(Semi-?finals?|Finals?)$/i.exec(name.trim());
  if (whole) return { stage: /^semi/i.test(whole[1]) ? 'semi' : 'final', number: WHOLE_STAGE };
  const ko = /^(Semi-?finals?|Finals?)\s*\|\s*(?:Game (\d)|(Sudden Death.*|Armageddon.*|Tie-?breaks?.*))$/i.exec(name.trim());
  if (!ko) return null;
  return { stage: /^semi/i.test(ko[1]) ? 'semi' : 'final', number: ko[2] ? Number(ko[2]) : KNOCKOUT_GAMES + 1 };
}

export function roundLabel(stage: WrbStage, number: number, unit: 'round' | 'game' = 'round'): string {
  if (stage === 'swiss') return `${unit === 'game' ? 'Game' : 'Round'} ${number}`;
  if (number === WHOLE_STAGE) return stage === 'semi' ? 'Semifinals' : 'Final';
  return `${stage === 'semi' ? 'Semifinal' : 'Final'}, ${number > KNOCKOUT_GAMES ? 'sudden death' : `game ${number}`}`;
}

/** Registered as "Given, Family" or known by the first part. */
const AS_WRITTEN = new Set(['Nihal, Sarin', 'Vaishali, Rameshbabu', 'Vantika, Agrawal']);

/** Registered family name first, without the comma. */
const inOrder = (name: string): string => (name === 'Erigaisi Arjun' ? 'Erigaisi, Arjun' : name);

/** "Carlsen, Magnus" to "Magnus Carlsen"; Chinese and Vietnamese names keep the family name first, initials ("Pranav, V") stay last. */
export function printName(name: string, fed?: string): string {
  const [family, given] = inOrder(name).split(',').map(s => s.trim());
  if (!given) return family;
  if (fed === 'CHN' || fed === 'VIE' || given.length <= 2 || AS_WRITTEN.has(name)) return `${family} ${given}`;
  return `${given} ${family}`;
}

export const familyName = (name: string): string => inOrder(name).split(',')[0].trim();

/** 9.5 to "9½", 0.5 to "½". */
export function formatPoints(p: number): string {
  const whole = Math.floor(p);
  return p === whole ? String(p) : `${whole || ''}½`;
}
