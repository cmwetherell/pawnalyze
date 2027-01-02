/**
 * The database, as queries see it. The Neon driver is not imported here on purpose: it reads the environment by computed
 * names, and Next.js then ties every cache entry whose code imports it to one deployment (docs/CACHING.md). So the server
 * hands the driver over when it starts (instrumentation.ts), and only the queries count towards a cache key.
 */
import { Kysely, PostgresDialect, type PostgresPool } from 'kysely';

const KEY = Symbol.for('pawnalyze.db.connect');
type Shared = { [KEY]?: (url: string | undefined) => PostgresPool };

export const provideDriver = (connect: (url: string | undefined) => PostgresPool): void => {
  (globalThis as Shared)[KEY] = connect;
};

/** A build does not run instrumentation.ts, but has node_modules: Node loads the driver there, unseen by the bundler.
 * On a server this import fails, which means instrumentation.ts did not run. */
async function driverOfBuild(): Promise<(url: string | undefined) => PostgresPool> {
  const { createPool } = await import(/* turbopackIgnore: true */ '@vercel/postgres') as typeof import('@vercel/postgres');
  return connectionString => createPool({ connectionString });
}

/** The driver rejects with the event of its socket, which prints as "[object Object]". */
const readable = (err: unknown): Error => {
  if (err instanceof Error) return err;
  const { message, error } = (err ?? {}) as { message?: string; error?: unknown };
  return new Error(`database: ${message || (error instanceof Error ? error.message : '') || 'connection failed'}`, { cause: error });
};

/** A connection that fails is tried again: nothing was asked yet, and one failure would stop a whole build. */
export const steady = (pool: PostgresPool, waits = [500, 2_000, 5_000]): PostgresPool => ({
  end: () => pool.end(),
  connect: async () => {
    for (let n = 0; ; n++) {
      try {
        const client = await pool.connect();
        const query = async (...args: unknown[]) => {
          try { return await (client.query as (...a: unknown[]) => Promise<unknown>).apply(client, args); } catch (err) { throw readable(err); }
        };
        return { query: query as typeof client.query, release: () => client.release() };
      } catch (err) {
        const reason = readable(err);
        console.warn(`[db] connection failed, try ${n + 1}: ${reason.message}`);
        if (n >= waits.length) throw reason;
        await new Promise(resolve => setTimeout(resolve, waits[n]));
      }
    }
  },
});

export const openDb = <T>(): Kysely<T> => new Kysely<T>({
  dialect: new PostgresDialect({
    pool: async () => {
      const connect = (globalThis as Shared)[KEY] ?? await driverOfBuild();
      // Read here, by name, so that another database means other cache entries.
      return steady(connect(process.env.POSTGRES_URL));
    },
  }),
});
