# Elite events

The site finds elite tournaments, publishes a page for each, follows it while it is played, and stops. Code: `lib/events`,
`components/events`, `app/simulations/[event]`, `app/api/cron/events`.

## What counts

`lib/events/eligibility.ts`: over the board, listed by Lichess at tier 4 or above, and either three or more players rated
2700+ (2500+ for a women's event) or a series in `SERIES` marked `always` (Grand Swiss, Candidates, Women's Grand Prix).
Online, team, junior and side events do not count.

Round-robins and plain Swisses publish themselves. Knockouts, the World Rapid and Blitz, Norway Chess and tables that add
up rapid and blitz are stored as `needs-work`: no page, a line in the health report, and someone has to build the format.

## When things happen

One Vercel cron (`vercel.json`) calls `/api/cron/events` every 3 minutes, all year. Vercel cannot schedule it by event.

| Moment | What it does |
| --- | --- |
| No round on | Reads a cached schedule and ends. No Lichess, and no database unless the cache has expired. |
| Twice a day | Looks at Lichess's broadcasts for new events up to 21 days ahead, and refreshes fields and pairings. |
| Classical round on | Reads it every 6 minutes. |
| Rapid or blitz round on | Reads it every 3 minutes. |

A forecast is made again only when a result, a rating or the field changed: 10,000 simulations for a round-robin, 2,500 for
a Swiss. The moves on the boards come from Lichess straight to the browser. The home page shows an event from 5 days before
it starts to 2 days after it ends.

Lichess answers 429 after a few quick requests and wants a minute of quiet. The job waits once, then leaves the rest for
the next look. `LICHESS_TOKEN` raises the limit.

## Is it well?

`/api/events/health` lists every event with its problems (`lib/events/checks.ts`). `error` is a fault: a round that is on and
was not read for 25 minutes, points that differ from Lichess's table, chances that do not add up, a forecast behind the
results. `todo` is work for a person.

## Work for a person

- **An event announced, not on Lichess yet**: add it with its field to `ANNOUNCED` in `lib/events/series.ts`, with FIDE IDs
  and a source. The broadcast takes over by the name in `tour`; check that name once Lichess lists the event.
- **A playoff decided first place**: put the winner in `OVERRIDES`. Until then the page says who is level.
- **Cut-out photos for the favorites**: the pages find a free photo by themselves (FIDE ID, Wikidata, Commons). For a cut-out
  run `scripts/events/cutout.py` and add the credit to `lib/wrb/photos.ts`.
- **A new format**: extend `classify` and the simulation, and record a past event of that format as a test.

## Tests

`npm test` plays the Tata Steel Masters 2026 and the Grand Swiss 2025 again, round by round, through the same code as the
job, and runs the health checks at every stage. `scripts/events/record.mts` records another finished event as a fixture;
`scripts/events/calibrate.mts` fits the draw rate and the white edge in `lib/events/model.ts` to past games.
