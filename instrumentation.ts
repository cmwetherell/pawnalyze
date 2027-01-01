/** Runs once when a server starts, before any request. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const [{ createPool }, { provideDriver }] = await Promise.all([import('@vercel/postgres'), import('@/lib/db')]);
  provideDriver((connectionString) => createPool({ connectionString }));
}
