---
spec: spec.md
status: approved
---

# Plan: 78. FTP on the Measures page

## Approach

- **The layers of tasks 72 to 76.** The domain works out the points and the W/kg from exact decimals, the API picks the
  entries, the browser writes and draws. The browser never divides watts by kilograms.
- **One rule for the tile and the chart.** `FtpRules.Points` takes results and weights and gives points with their W/kg.
  The tile asks it for the latest result alone, so the two can't disagree. Rejected: a second calculation in the
  overview.
- **The latest result is in `GET /api/body`; the chart has a request of its own**, `GET /api/body/ftp/chart`. The page
  needs the first to know whether there is a tile and a chart at all; the second changes with the period and may fail
  alone (AC-16, AC-18). Rejected: a sixth line in `GET /api/body/chart`, which would tie the two periods together.
- **The FTP card makes its own request**, as the cards of the Progress page do; for "Changes over time" the page makes
  it. The page shows the card only once there is a result, so without one nothing is asked. After any change the page
  tells it to ask again.
- **The shared chart changes in one place**: `ChartCard` takes its periods, with today's two as the default. The watts
  and the W/kg are one text ("265 W · 3.22 W/kg") in the value's place, so the box and the table need no new column.
- **The demo's older activities are plain rows of the template**, at fixed days back. Rejected: making them up in code
  from a pattern, which is harder to read and to check than 50 rows.

### Checked before writing this

Throwaway scripts, outside the repository:

- **Can fixed days back fill the demo's charts?** Yes, with 50 more activities (62 in all). On every creation day of 2027
  and 2028 (a leap year), each of the eleven months has a ride, a run and a walk, and each full week of the 3 months a
  ride and a run. No two of the new ones share a day, and all are older than the oldest session, so nothing overlaps.
- **Do six tiles fit in one row?** Measured in WebKit at the tests' iPad size, with the longest usual Polish values. In
  landscape yes, but with the sidebar open only by 2 px. In portrait no: a value needs 76 px and has 68. So portrait gets
  two rows of three, as Q5 allows.

Read in the code: **the API refuses a policy date more than one day ahead** of today in UTC, and then nobody can get past
the consent page. See Deploy.

## Changes

**Domain** (through the `domain-rule` skill)

- `contracts/domain-cases/ftp-chart.json`: input `results` (`date`, `watts`) and `weights` (`date`, `weightKg`), the
  results in the order added; expected points (`date`, `watts`, `wattsPerKilogram`, null without a weight).
- `Body/FtpRules.cs`, `Points(results, weights)`: a point per date, the result added last wins, oldest first. The weights
  become one average per week (`BodyWeek.Average`, one decimal); a result takes its own week's, or the last earlier
  week's. Rounded to two decimals, halves away from zero.

**Database**

- `FtpResult` (`ftp_results`): ID, user, date, watts (`integer`), `AddedAt`. Index on user and date; deleted with the
  user.
- One migration, `AddFtpResults`, which only creates the table. No existing row changes.

**API** (through the `api-change` skill), in `Features/Body/`; the FTP gets files of its own (`FtpEndpoints.cs`,
`FtpContracts.cs`), as `BodyEndpoints.cs` is long already

- `POST /api/body/ftp` (`AddFtpResult`): `date` and `watts`, both required, 50–600. A whole number by its type: 250.5 is
  refused as the body is read. The date rule and its message are the other entries'.
- `DELETE /api/body/ftp/{id}` (`DeleteFtpResult`): 404 for another user's.
- `GET /api/body/ftp/chart?today=&period=` (`GetFtpChart`): `points`. The period works as on `GET /api/body/chart`, up to
  the current Sunday. The weights are read without the period's start, up to the last result's Sunday (AC-23).
- `BodyOverviewResponse` gains `latestFtp` (watts, date, W/kg) and `recentFtp` (the last five added), both optional in the
  document. For `latestFtp` it reads only the weights of the one week that counts.
- **Export**: `ftpResults`, optional, by date; the format version stays 1.
- **Demo**, in the template:
  - `ftpResults`: 236, 244, 251 and 260 W, 340, 230, 110 and 20 days back.
  - Rides every 7 days from 34 to 97 days back, then every 28 to 349.
  - Runs every 7 days from 30 to 93, then every 28 to 345.
  - Walks every 28 days from 50 to 358.
  - The new activities' names differ from those the tests find by name ("Evening run", "Ride by the river").

**Web**

- `features/charts/`:
  - `ChartCard` gets the input `periods`.
  - `chart-format.ts` gets `ftpScale` (watts, no change) and `ftpAxis`, which widens a range under 40 W evenly on both
    sides and ends on whole steps.
  - `firstPeriod` (1 year) is the one place every chart takes its first period from.
- `features/measures/`:
  - `ftp-card/`: the request, the period, the last answer kept while another loads, and one line. It uses the star, a look
    no line of "Changes over time" has. Periods: 1 year and All.
  - `add-ftp-dialog/`: as `AddWeightDialog`, with whole numbers (`parseWholeNumber`) and the hint.
  - `LatestCard`: the third button and the sixth tile. `LatestTileButton`: an optional line under the value, for the W/kg.
    Six tiles stand in one row in landscape and three a row in portrait; on a phone the FTP has a row of its own, and the
    buttons wrap.
  - `BodyEntryKind` gains `ftp`, which carries the list, its Delete and the focus afterwards.
  - `Measures`: the new texts, and the FTP card told to ask again after any change, a weight's too (AC-24).
- `VolumeCard`, `DistanceCard` and `Measures` start from `firstPeriod`.
- `en.json`, `pl.json`: the new texts, and "All" / "Wszystko" back among the periods. `legal/en.json`, `legal/pl.json`: the
  item the spec gives. `legal-details.ts`: the date, last (see Deploy).

**Docs**: the spec's scope changes, `docs/design/README.md`, and the notes in `api/CLAUDE.md`, `web/CLAUDE.md` and the
Demo, Measures and Charts files. Nothing on the server.

## Tests

Each is written first and seen failing.

| Criterion | Test                                                                                              | Where                                            |
| --------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| AC-1, 2   | none, one, several out of order, two on one date; the worked example                              | `ftp-chart.json`, `FtpChartTests`                |
| AC-3      | the overview and the chart after an add                                                           | `FtpEndpointTests`                               |
| AC-4, 5   | 49, 50, 600, 601, 250.5, null, missing; the latest date on Earth and the day after                | `FtpEndpointTests`                               |
| AC-6      | two on the latest date, then one deleted                                                          | `FtpEndpointTests`                               |
| AC-7      | the period's first Monday and the day before, for 1 year and All; an unknown period is a 400      | `FtpEndpointTests`                               |
| AC-8      | another user's result in the overview, the chart and a delete; no login; no watts in the logs     | `FtpEndpointTests`                               |
| AC-9      | the export's order and version; the rows gone with the account                                    | `ExportEndpointTests`, `AccountDeletionTests`    |
| AC-10     | four results, rising, within the request's limits, in both languages; the latest has a W/kg       | `DemoTemplateTests`, `DemoAccountTests`          |
| AC-11     | the document's diff is additive; an overview without the new fields parses                        | `scripts/check-openapi.sh`, `measures.spec.ts`   |
| AC-12     | tile, chart and button, with and without results; no chart request without                        | `measures.spec.ts`, `latest-card.spec.ts`        |
| AC-13     | 49, 601, 250.5, letters and tomorrow; a failed save                                               | `add-ftp-dialog.spec.ts`                         |
| AC-14     | after an add and a delete; the last one closes the list and moves the focus to "Add FTP"          | `measures.spec.ts`                               |
| AC-15     | the box with and without W/kg, no %; one result; none in the period                               | `ftp-card.spec.ts`                               |
| AC-16     | the periods offered and chosen; switching one asks for no other chart                             | `ftp-card.spec.ts`, `measures.spec.ts`           |
| AC-17     | 250 and 252 W, one value, 50 and 600 W                                                            | `chart-format.spec.ts`                           |
| AC-18     | the FTP request fails, then "Try again"                                                           | `measures.spec.ts`                               |
| AC-19     | the longest Polish values and three buttons, on every size; the rows of tiles                     | `e2e/measures.spec.ts`                           |
| AC-20     | add, see on tile and chart, delete; twice, by language and theme                                  | `e2e/measures.spec.ts`                           |
| AC-21     | the FTP item in both languages; the date by hand                                                  | `legal-page.spec.ts`, manual                     |
| AC-22     | the worked example; 242 W at 80.0 kg is 3.03, not 3.02                                            | `ftp-chart.json`                                 |
| AC-23     | an earlier week, only later weeks, no weights; an earlier week before the period                  | `ftp-chart.json`, `FtpEndpointTests`             |
| AC-24     | the tile with and without W/kg; a weight added and deleted asks for both again                    | `latest-card.spec.ts`, `measures.spec.ts`        |
| AC-25     | a weight on the Monday, on the Sunday, deleted; another user's                                    | `FtpEndpointTests`                               |
| AC-26     | the first request of each chart is for 1 year; 3 months picked                                    | the specs of both pages and of the Progress cards |
| AC-27     | every creation day of a leap and a common year                                                    | `DemoTemplateTests`                              |
| AC-28     | today's tests of task 70, over all 62 activities                                                  | `DemoTemplateTests`                              |
| AC-29     | at least eleven months in each chart's table, weeks at 3 months, an older activity in the history | `e2e/demo.spec.ts`                               |

**Tests that change what they expect**, because the behaviour does:

- 3 months as the first period: the card and page specs, and the end-to-end tests that pick "1 year".
- 12 activities, and 42.6 km and 5.2 km as the first points: `DemoTemplateTests`, `DemoAccountTests`, `e2e/demo.spec.ts`.
- Five tiles in one row: `e2e/measures.spec.ts` and `e2e/demo.spec.ts` get the sixth tile and the portrait rows.

## Order of work

Each step ends with every check of the side it touches passing.

1. **The demo's activities**: the 50 rows and their tests (AC-27, 28).
2. **1 year first**: `firstPeriod` on the four charts, their specs (AC-26) and the demo's end-to-end test (AC-29). After
   step 1, so the demo's charts are never nearly empty.
3. **The rule**: the cases, then `FtpRules` (AC-1, 2, 22, 23).
4. **The API**: the table, the endpoints, the overview, the export, the demo's results; the client regenerated (AC-3 to
   11, 25).
5. **The chart's parts**: the periods as an input, the scale and the axis (AC-17).
6. **The page**: the dialog, the tile, the card (AC-12 to 16, 18, 24).
7. **Whole flow**: end-to-end tests, the policy's text, the scope and the notes, every check of both sides (AC-19 to 21).

## Deploy and risks

- **The policy's date sets the day of the merge: December 25, 2026 at the earliest.** The live one is already
  `2026-12-24`, and only a later one asks the accounts again. It can't be set far ahead either: the API refuses a date
  more than a day ahead, so every login would stop at the consent page, in the end-to-end tests too. So the build leaves
  the date alone, and the last commit before the merge sets it to that day.
- **The migration only adds a table.** The old API doesn't know it, so going back to the old images needs nothing.
  Results added meanwhile stay stored.
- **Old tabs** ignore the new fields. A new tab that meets the old API during the deploy shows no tile, and "Add FTP"
  fails with the usual message.
- **Only new demos** get the results and the older activities; those already open expire within a day.
- **The chart reads the weights back to the first one.** At three a week that is about 150 small rows a year. If it is
  ever slow, SQL can average the weeks, without a change in the contract.
- **By eye, by the owner**: the Latest card in landscape with the sidebar open, where the room is tightest, and the FTP
  line in both themes.
- **The session screen isn't touched**, so `/ipad-check` isn't due.

## Decisions

- 2026-12-23 (read from the spec): the FTP chart offers two periods, 1 year and All. The spec names only these for it, and
  Q2 rejected 3 months as often empty.
- 2026-12-23 (measured): six tiles stand in two rows of three in portrait, the fallback of Q5.
- 2026-12-23: in a new demo the first walk and the first run can fall in different months, so one of the two lines may
  begin at 0 km. Accepted: AC-29 asks for eleven months, and evening it out would tie the rows to the creation day.

## Open questions

None.
