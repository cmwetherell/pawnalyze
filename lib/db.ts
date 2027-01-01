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

export const openDb = <T>(): Kysely<T> => new Kysely<T>({
  dialect: new PostgresDialect({
    pool: async () => {
      const connect = (globalThis as Shared)[KEY] ?? await driverOfBuild();
      // Read here, by name, so that another database means other cache entries.
      return connect(process.env.POSTGRES_URL);
    },
  }),
});
