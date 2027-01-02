# Elite events

The site finds elite tournaments, publishes a page for each, follows it while it is played, and stops. Code: `lib/events`,
`components/events`, `app/simulations/[event]`, `app/api/cron/events`.

## What counts

`lib/events/eligibility.ts`: over the board, listed by Lichess at tier 4 or above, and either three or more players rated
2700+ (2500+ for a women's event) or a series in `SERIES` marked `always` (Grand Swiss, Candidates, Women's Grand Prix).
Online, team, junior and side events do not count.

Matches between two players count too: every world championship match, and a duel where one player is rated 2700+ (2500+ for
women) and the other at most 60 points below that bar. The broadcast has to call it a match, because two names can also be a
field that is still filling up.

Round-robins, plain Swisses and matches publish themselves. Knockouts, the World Rapid and Blitz, Norway Chess and tables that add
up rapid and blitz are stored as `needs-work`: no page, a line in the health report, and someone has to build the format.

## When things happen

One Vercel cron (`vercel.json`) calls `/api/cron/events` every 3 minutes, all year. Vercel cannot schedule it by event.

| Moment | What it does |
| --- | --- |
| No round on | Reads a cached schedule and ends. No Lichess, and no database unless the cache has expired. |
| Every 3 hours from two days before a published event | The same look as the one below, for late changes of the lineup. |
| Twice a day | Looks at Lichess's broadcasts for new events up to 21 days ahead, and refreshes fields and pairings. It looks again 45 minutes after the start of an event whose field was still unknown. |
| At those looks | Takes the ratings of announced players from FIDE's list of the month, until their event begins. See Ratings below. |
| Classical round on | Reads it every 6 minutes. |
| Rapid or blitz round on | Reads it every 3 minutes. |
| Three days after the end | Looks no more. The page stays in the shared cache; see [CACHING.md](CACHING.md). |

A forecast is made again only when a result, a rating or the field changed: 10,000 simulations for a round-robin or a match,
2,500 for a Swiss. The moves on the boards come from Lichess straight to the browser. See below for
the home page.

### What if

A reader can pick results of games still to play, and the odds follow (`components/events/WhatIf.tsx`). The simulator of the site
runs in a worker in the reader's browser, 20,000 simulations in under half a second on a computer, so it costs no server time and
no database. A picked game counts as played: `lib/events/start.ts` gives both the site and the reader the same state to start from.
Games are listed by round, by game in a match, and by player while the pairings are not known. A move under one point is not
shown, because two samples differ by that much. A Swiss has none: who meets whom depends on the results.

### The home page

`lib/home/pick.ts` decides, again every hour and after every change of an event:

- **On top**: the event being played; else the last winner, for two days; else the next event with a forecast, however far away;
  else the last winner still.
- **Recent results**: the five newest finished events with a known winner, without the one on top.
- **The odds chart**: the newest finished event with a forecast after every round.

Events with pages of their own (World Rapid and Blitz, the Olympiad, the World Championship 2026, the Candidates) are listed in
`lib/home/queries.ts`.

### What it costs

Measured on 2026-12-31: a run between events takes 0.1 to 0.3 s and 40 to 160 ms of CPU, does not touch the database, and there
are about 14,600 a month. That is about $0.10 a month on Vercel. While a round is on, Neon stays awake.

Lichess answers 429 after a few quick requests and wants a minute of quiet. The job waits once, then leaves the rest for
the next look. `LICHESS_TOKEN` raises the limit.

### Share images

`app/simulations/[event]/opengraph-image.tsx`, drawn by `lib/events/ogImage.tsx`: the four favorites with their chances (two players
face to face for a match), the strongest confirmed players while a field is incomplete, and the first four at the end. Player pages
share their event's image. It is kept with the event's tag and drawn again only when somebody asks for it after a change, from
the cached event, so it never wakes the database by itself. Sites that show a shared link keep their own copy, often for days.

Satori reads no WebP, so every cut-out has a smaller PNG (`NAME-cut-og.png`) beside it; `npm test` fails when one is missing.
`OG_OUT=/tmp/og npx tsx --test tests/events/og.test.ts` writes the cards of each stage to a folder, to look at after a change.

## Ratings

`.github/workflows/fide-ratings.yml` reads FIDE's three monthly lists (classical, rapid and blitz: about 33 MB), checks them and
publishes the strong players, and everybody announced, as `fide-<month>.json` in the release `fide-ratings`. It needs no secret and
no deployment. The site reads that file when it looks for events (`lib/events/ratings.ts`).

| What happens | What the site does |
| --- | --- |
| FIDE corrects a list | The workflow reads it again every Monday; the site takes the change over at its next look. |
| The list fails a check (`faultsOf` in `lib/ratings/fide.ts`) | Nothing is published, the workflow fails and GitHub sends a mail. |
| No list by the 4th | Lichess is asked, 16 players at a time. After a refusal the rest waits six hours. |
| Lichess refuses too | The ratings from before stay. The health report says so from the 3rd: an error when an event is less than a week away. |
| An announced player is on no list, or has another name there | The list is published, and the workflow fails with the name: look at the FIDE ID. |

A pull request that changes this code runs it on the real lists and publishes nothing. By hand: `npx tsx scripts/ratings/fide.mts /tmp/out 2027-01` writes the file without publishing it.

## When the lineup changes

`lib/events/lineup.ts`; every change is kept in the event's `config.lineup` with the day it was seen, and told on its page.

| What happens | What the site does |
| --- | --- |
| Replaced before round 1 | The new player takes the place and the odds are made again. The old player's page stays and links to the new one. |
| Left, nobody named yet | One or two empty places get a stand-in of average rating, shown as "To be announced". A field that was never complete has no odds. |
| Lichess lists more players than places | The pairings decide; without them the field from before stays and the health report has an error. |
| No game in two finished rounds in a row | The player counts as gone. The page says "has not played since round N" until a person confirms it. A player who sits down again is back. |
| Gone from a round-robin before half of the games | None of their results count, for anyone (FIDE Competition Rules 6.6). They are at the foot of the table. |
| Gone from a round-robin after that | All results count, and the opponents left get a point each. |
| Gone from a Swiss | All results count; nobody is paired with them. |
| A match is broken off | Name the winner in `OVERRIDES`. |

Odds made before a withdrawal was noticed stay as they were published.

## Is it well?

`/api/events/health` lists every event with its problems (`lib/events/checks.ts`). `error` is a fault: a round that is on and
was not read for 25 minutes, points that differ from Lichess's table, chances that do not add up, a forecast behind the
results, more players listed than there are places. `todo` is work for a person.

## Posts about an event

`scripts/social/draft.mts` drafts a post for X with one chart; a person posts it. It reads `/api/events/<address>`, which comes
from the shared cache, so it does not wake the database.

```
npx tsx scripts/social/draft.mts /tmp/posts tata-steel-masters-2027
```

`lib/events/story.ts` decides whether the last session of play is worth a post. A day of rapid or blitz is one session.

| Moment | When |
| --- | --- |
| Before round 1 | always |
| A new favorite | at 20% or more, 3 points ahead of the next, and up by 5 |
| A big move | someone's chance to win moved by 12 points or more |
| One round left | unless one player is above 95% |
| The end | always: the winner, and the chance we gave them before round 1 |

On past events that makes 7 posts for the 13 rounds of Tata Steel 2026 and 3 for the 2026 title match.

## Work for a person

- **An event announced, not on Lichess yet**: add it to `ANNOUNCED` in `lib/events/series.ts` as soon as the organizer names
  players, with FIDE IDs, a source and the full `size` of the field. The page comes with the deployment. While places are open
  it shows who is confirmed and no odds; add the others as they are named. The broadcast takes over by the name in `tour`
  once it has the whole field; check that name when Lichess lists the event.
- **A playoff decided first place**: put the winner in `OVERRIDES`. Until then the page says who is level.
- **A player withdrew**: when the organizer confirms it, put it in `WITHDRAWN` (`lib/events/series.ts`): `after` is the last round
  played, 0 with `in` for a replacement before the event, null for someone who only missed rounds and is still playing. The health
  report asks for it.
- **Cut-out photos**: the pages find a free photo by themselves (FIDE ID, Wikidata, Commons) for everyone in a field of up to 20,
  and for the first ten and the strongest of a bigger one. Photos stay in `elite_photos`, so the next event has them. The health
  report names those near the top without a cut-out; for one run `scripts/events/cutout.py`, commit both files it writes and add the credit to `lib/wrb/photos.ts`.
- **A result was corrected later than three days after the end**: change the stored event, then open `/revalidate?event=<its address>`.
- **A new format**: extend `classify` and the simulation, and record a past event of that format as a test.

## Tests

`npm test` plays the Tata Steel Masters 2026, the Grand Swiss 2025 and the World Championship 2026 again, round by round, through the same code as the
job, and runs the health checks at every stage. `tests/events/lineup.test.ts` plays them with late changes of the lineup. `scripts/events/record.mts` records another finished event as a fixture;
`scripts/events/calibrate.mts` fits the draw rate and the white edge in `lib/events/model.ts` to past games.
