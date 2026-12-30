/**
 * Reads from Lichess in the visitor's browser, shared by everything on the page.
 *
 * Lichess limits how often one address may ask, and wants a full minute of quiet after a refusal. So the parts of a page
 * share their answers, and after one refusal all of them read through this site (app/api/live/lichess) until the minute is over.
 */
import { withTimeout } from './store';

export const LICHESS = 'https://lichess.org';
export const QUIET_MS = 65_000;
/** Two parts of the page that want the same thing within this time get one answer. */
const SHARED_MS = 8_000;
const TIMEOUT_MS = 15_000;

const relayed = (path: string) => `/api/live/lichess?path=${encodeURIComponent(path)}`;

let quietUntil = 0;
export const quietFor = (): number => Math.max(0, quietUntil - Date.now());
/** Lichess refused: a 429 can reach the browser as a plain network error, so any failure counts. */
export const refused = () => { quietUntil = Date.now() + QUIET_MS; };

async function read(path: string): Promise<string> {
  const signal = withTimeout(new AbortController().signal, TIMEOUT_MS);
  if (quietFor() === 0) {
    const res = await fetch(`${LICHESS}${path}`, { signal, cache: 'no-store' }).catch(() => null);
    if (res?.ok) return res.text();
    refused();
  }
  const res = await fetch(relayed(path), { signal: withTimeout(new AbortController().signal, TIMEOUT_MS), cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

const shared = new Map<string, { at: number; text: Promise<string> }>();

/** The answer to a public Lichess path, straight or through this site. */
export function readLichess(path: string): Promise<string> {
  const known = shared.get(path);
  if (known && Date.now() - known.at < SHARED_MS) return known.text;
  const text = read(path);
  shared.set(path, { at: Date.now(), text });
  text.catch(() => shared.delete(path));
  return text;
}
