# Caching, so the database can sleep

Neon bills for every minute it is awake and falls asleep after about five idle minutes. One query every few minutes, from one
crawler, keeps it awake all day. So a page must never need the database only because someone opened it.

## The rule

What a page reads goes in the cache that all servers share, until something changes it:

```ts
'use cache: remote';
cacheLife('max');       // read again after 30 days
cacheTag(tagOfTheEvent);
```

- Plain `'use cache'` lives in one server's memory. Every new server reads the database again, and crawlers start many. The
  lint (`own-cache` in `scripts/check-drift.mjs`) refuses it in `lib/`; a line that is right says why after `drift-ok:`.
- One tag for each event. A tag shared by all events sends every finished one back to the database whenever a live one changes.
- An entry can hold 2 MB. `fromDb` (`lib/fromDb.ts`) logs an error when one comes close; split it then.
- Nothing refreshes on a timer. Whoever writes to the database clears the tags of what changed.

## When an event ends

Nothing to do. An elite event is looked at for three more days, for late corrections, and then nothing clears its tag. An
event with a sync of its own is finished when its cron is removed from `vercel.json`: check that nothing else clears its tag.

To refresh a finished event after a correction, open `/revalidate?event=<address>`, for example `tata-steel-masters-2027` or
`blitz-open`. `/revalidate` alone refreshes the Candidates, the Olympiad and the World Championship.

## What still wakes it

- A deployment: its build reads everything once. The shared cache itself survives it (see below).
- A round being played, and the search for new events twice a day.
- A visitor's own picks in a scenario explorer, the first time someone makes them.
- `/api/events/health`.

## Across deployments

Since Next.js 16.5 an entry outlives the deployment that made it. Its key comes from the code of the cached function, all it
imports, and the environment variables that code reads. So:

- A change to a query, or to a module it imports, reads that data again. Keep those imports few.
- Cached code may only read environment variables by name (`process.env.POSTGRES_URL`). `process.env[name]` anywhere in its
  imports, libraries included, ties every entry to one deployment, and each release then wakes the database for an hour or two.
  The Neon driver does that, so queries use `openDb` (`lib/db.ts`) and the server hands the driver over when it starts
  (`instrumentation.ts`; a build loads it itself). The lint refuses a direct import.
- To check after adding a library: `npx next build --experimental-build-mode compile`, then look in
  `.next/server/server-reference-manifest.json`. Each worker of a cached query should have a `durability`.
- A deployment no longer hides a forgotten tag. A script that writes to the database must be followed by `/revalidate`.

## Is it working?

Search the production logs for `[db] loading`. Between events and deployments the same line should not come twice. Look
at it in the regular check of the site; a line that repeats names what to fix.
