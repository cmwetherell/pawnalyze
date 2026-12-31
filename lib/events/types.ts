/** Elite tournaments published by the site on its own: found on Lichess or announced in ./series, kept in the elite_* tables. */
import type { PhotoCredit } from '@/lib/wcc/photos';
import type { WrbGame, WrbPlayer, WrbRound } from '@/lib/wrb/types';

/** A match is two players and a fixed number of games; it ends when one of them has more than half. */
export type EventKind = 'round-robin' | 'swiss' | 'match';
export type EventClock = 'classical' | 'rapid' | 'blitz';
/** `watching`: not enough is known of the field yet. `needs-work`: elite, but the simulator does not know the format. Only `published` has a page. */
export type EventState = 'watching' | 'needs-work' | 'published';

export interface EventConfig {
  slug: string;
  name: string;
  section: 'open' | 'women';
  kind: EventKind;
  /** Games between each pair of a round-robin, or of the match. */
  cycles: number;
  /** Players of an announced round-robin once it is complete: the field may be known only in part. */
  size?: number;
  rounds: number;
  clock: EventClock;
  timeControl: string;
  location: string;
  website: string | null;
  /** First and last day, ISO. */
  startsAt: string;
  endsAt: string;
  /** Places that matter below the first: "a place in the Candidates". */
  spots: { n: number; label: string } | null;
  /** A tie for first is played off; without it the tiebreak decides. */
  playoff: boolean;
  /** Lichess broadcast; null until it is listed. */
  tourId: string | null;
  /** FIDE ID, where the games alone do not name the winner (a playoff). */
  winner: number | null;
}

export type EventPhoto = PhotoCredit & { cutout?: boolean };

export interface EventRecord {
  config: EventConfig;
  state: EventState;
  /** Why it is not published. */
  reason: string | null;
  players: WrbPlayer[];
  rounds: WrbRound[];
  games: WrbGame[];
  /** By FIDE ID. */
  photos: Record<string, EventPhoto>;
  /** Last pass that read Lichess without an error. */
  syncedAt: string | null;
  error: string | null;
}

export interface EventOdds { fideId: number; pTitle: number; /** To finish in the places of `spots`, else in the first three. */ pTop: number; points: number }
/** A forecast: after round `seq`, or LIVE_SEQ for one made with a round half played. */
export interface EventForecast { seq: number; basis: string; sims: number; odds: EventOdds[] }

export const LIVE_SEQ = 1000;
