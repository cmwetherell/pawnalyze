import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PostgresPool, PostgresPoolClient } from 'kysely';
import { steady } from '@/lib/db';

const client = { query: async () => ({ rows: [1] }), release: () => {} } as unknown as PostgresPoolClient;
const pool = (failures: number) => {
  let calls = 0;
  return { calls: () => calls, pool: { end: async () => {}, connect: async () => { if (calls++ < failures) throw { type: 'error', message: 'socket hang up' }; return client; } } as PostgresPool };
};

test('a failed connection is tried again', async () => {
  const p = pool(2);
  const c = await steady(p.pool, [0, 0]).connect();
  assert.equal(p.calls(), 3);
  assert.deepEqual(await c.query('select 1', []), { rows: [1] });
});

test('the reason can be read when it keeps failing', async () => {
  const p = pool(9);
  await assert.rejects(steady(p.pool, [0]).connect(), /database: socket hang up/);
  assert.equal(p.calls(), 2);
});
