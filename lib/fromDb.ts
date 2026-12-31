/** Vercel's shared cache (Runtime Cache) refuses an entry over 2 MB; the stored form is somewhat bigger than the JSON. */
const WARN_BYTES = 1_400_000;

/**
 * Reads the database for a function with `'use cache: remote'`, and logs it: "[db] loading ..." in the production logs is
 * what woke Neon, and for a finished event it should be rare. See docs/CACHING.md.
 */
export async function fromDb<T>(what: string, read: () => Promise<T>): Promise<T> {
  const data = await read();
  const bytes = Buffer.byteLength(JSON.stringify(data) ?? '');
  console.info(`[db] loading ${what}: ${Math.round(bytes / 1000)} kB`);
  if (bytes > WARN_BYTES) console.error(`[db] ${what} is ${Math.round(bytes / 1000)} kB, too close to the 2 MB the shared cache takes: split it, or every server loads it again`);
  return data;
}
