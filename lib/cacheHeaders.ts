/**
 * CDN headers for simulation results.
 *
 * Neon suspends the database after a few idle minutes and bills for every minute it is awake, so nothing may query it on
 * a timer. Stored results change only when the pipeline writes them, and it then calls /revalidate. So data functions use
 * `'use cache: remote'` and `cacheLife('max')` with tags (docs/CACHING.md), and API responses stay on the CDN until the next deployment or for 30 days.
 */
export const RESULT_CACHE_HEADERS = { 'Cache-Control': 'public, s-maxage=2592000, stale-while-revalidate=31536000' };
