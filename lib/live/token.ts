/** Server only. Lichess allows more requests a minute with a personal token; it needs no scopes. Everything works without one. */
export const lichessAuth = (): Record<string, string> => (process.env.LICHESS_TOKEN ? { Authorization: `Bearer ${process.env.LICHESS_TOKEN}` } : {});
