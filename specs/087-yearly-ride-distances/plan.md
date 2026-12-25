---
spec: spec.md
status: approved
---

# Plan: 87. Total bike distance per year

## Approach

A new rule adds up the years, a new endpoint answers them, and a new small card draws them on the shared `ChartCard`.

- **An endpoint of its own**, `GET /api/progress/distances/bike/years?today=`. A `YEAR` step on the existing one would reach
  open tabs, whose zod schema refuses a value it doesn't know (spec, Decisions).
- **A rule of its own beside the existing one**, `DistanceChartRules.Years`. `Chart` works with lines, a period and
  dates; the years need none of them. Both use the class's private `Kilometers`, so the rounding exists once.
- **Added up in C#, not in SQL**: the hand-computed cases then prove the numbers without a database. The query sends two
  columns per ride, for a history the bike chart already reads whole.
- **A card of its own, `YearlyDistanceCard`**, not a third `chartName` of `DistanceCard`, which is built around sports, a
  period and a `step`. All the drawing stays shared.
- **The same time axis**: a year is drawn at its January 1. ECharts, left alone, names every third year of 16 on an iPad,
  though all fit, and names months beside a single year. So the axis is told which dates to name (`customValues`), and
  `hideOverlap` drops those that don't fit. Tried with the installed ECharts: 16 years are all named at 700 and 900 px,
  every fourth at 330 px, where the bars are still 9 px wide.

## Changes

**Domain** (`domain-rule` skill)

- `contracts/domain-cases/yearly-distances.json`: new. Input: `today` and `distances` (`date`, `meters`); expected: `years`
  (`year`, `kilometers`).
- `DistanceChartRules.Years(today, distances)`, with the records `DatedDistance` and `YearDistance`: drops later years, adds
  exact metres by year, and gives every year from the first with a ride to today's. No rides, no years.

**API** (`api-change` skill), in `DistanceChartEndpoints.cs`

- `GetBikeYears` answers `BikeYearsResponse { years: [{ year, kilometers }] }`, oldest first. A missing or bad `today` is a
  400, as on `GET /api/body`.
- The filter of the activities (the user's, a distance above 0, the chart's sport types) moves to one private method used by
  both queries. `today` is held to `LatestDate.OnEarth`, as on the other charts.
- The OpenAPI document and the web client are regenerated.

**Web, shared chart** (`features/charts/`)

- `ChartScale.isMonthly` becomes `pointSpan: 'day' | 'week' | 'month' | 'year'`. It decides the room at the axis' ends (half a
  year is new), the least step between labels, and how a label is written ("2026" for a year).
- `ChartCard`: `period` can be left out, and then there is no switch.

**Web, page** (`features/progress/`)

- `yearly-distance-card/`: asks for the years, turns each into a point dated January 1, and gives `ChartCard` one line of
  bars ("All rides", `barLook`). The box's heading and the table's date are the year alone. It keeps the last answer while a
  new day's loads, and renders nothing without years.
- `progress.html`: the card goes directly under "Bike distances".
- `en.json`, `pl.json`: `progress.distances.yearsTitle` and `yearsSubtitle`. "All rides" is reused.

**End-to-end**: a new test in `progress.spec.ts`, once per language and theme; a check added to the demo's in `demo.spec.ts`.

**Docs**: the spec's Scope changes in `project-scope.md`; the Progress notes in `api/CLAUDE.md` and `web/CLAUDE.md`;
`features/charts/CLAUDE.md`; the chart lists in `docs/design/README.md`.

Not touched: the database, server configuration, the demo's data, the legal texts.

## Tests

Paths: the API's are under `api/tests/`, the web's under `web/projects/workouterr/src/app/features/`.

| Criterion  | Test                                                                                       | Where |
| ---------- | ------------------------------------------------------------------------------------------ | ----- |
| AC-1 to 5  | One case per behaviour: the worked example, December 31 and January 1, an empty year, an empty current year, later this year, a later year, a half, 0.04 km three times, the least 0.1, no rides, only later rides | `yearly-distances.json`, run by a new `YearlyDistanceTests` |
| AC-6       | Six kinds of ride of 1, 2, 4, … km, and the others: the sum tells which are in it           | `DistanceChartEndpointTests` |
| AC-7       | 23:30 on December 31 in New York, 00:30 on January 1 in Warsaw                              | `DistanceChartEndpointTests` |
| AC-8       | Rides with no distance and with 0, in a year before the first real one                      | `DistanceChartEndpointTests` |
| AC-9       | Two users; logged out: 401; `today` missing or not a date: 400                              | `DistanceChartEndpointTests` |
| AC-10      | `today=9999-12-31`                                                                          | `DistanceChartEndpointTests` |
| AC-11      | The document's diff only adds; the API tests that exist pass with unchanged expectations    | `check-openapi.sh`, `check-api-client.sh` |
| AC-12      | Title, one line of bars, no radio buttons; the other cards keep their two                   | `yearly-distance-card.spec.ts`, `progress.spec.ts` |
| AC-12      | Whole bars apart from each other for 1, 3 and 16 years; each label a year with a bar, once; km from 0 | `lines-chart.spec.ts`, `chart-format.spec.ts` |
| AC-13      | Tap, hover, the current year's heading "2026", closing                                      | `yearly-distance-card.spec.ts` |
| AC-14      | One year; no years: no element, no gap                                                      | `yearly-distance-card.spec.ts` |
| AC-15      | A 500 on this request only, then "Try again"                                                | `progress.spec.ts` |
| AC-16      | The table's rows, a 0 km year among them                                                    | `yearly-distance-card.spec.ts` |
| AC-17      | Imported: two rides two years ago (69.4 km), none last year, one on this January 1 at noon UTC (34.7 km) | `e2e/progress.spec.ts` |
| AC-18      | The table's last row is the current year; one or two rows                                   | `e2e/demo.spec.ts` |
| AC-19      | The owner compares the years with Strava's                                                  | by hand, after the deploy |

## Order of work

Each step starts with its failing test and ends with that side's checks green.

1. **The rule**: the cases, `YearlyDistanceTests`, then `DistanceChartRules.Years`.
2. **The endpoint**: its tests, the endpoint, the regenerated document and client, both contract scripts.
3. **`pointSpan`**: only a rename. The month flag goes, with nothing on screen different.
4. **Years on the shared chart**: the year's room, labels and axis text; `ChartCard` without a period.
5. **The card**: its spec, the component, the texts, its place on the page. Every test of `progress.spec.ts` now also
   answers the new request, as `verify` refuses one left open.
6. **Whole flow**: the end-to-end tests.
7. **Docs**: scope and notes. Then every check of both sides once more, and `npm run e2e` in full.

## Deploy and risks

- **Deploy**: no migration, configuration or server change. Old tabs never ask for the new address.
- **During the deploy**, a new page that reaches the old API gets a 404: this card says it couldn't load, and "Try again"
  works once the new API is up. A rollback needs nothing.
- **The shared chart** is also under Measures and "Volume". Step 3 is apart from step 4 so that their tests prove the rename
  before anything new is added.
- **The newest year can be without its label** on a phone with many years, as ECharts picks which to drop. The spec allows
  it, and the box names the year.
- **By eye, by the owner**: the bars in both themes with real data, together with AC-19.
- **iPad checklist**: not due, as the session screen doesn't change.

## Decisions

- 2026-12-25 (the plan): the card keeps the legend under the chart, with its one entry "All rides", as every chart has. The
  spec doesn't mention it; hiding it would need another option on `ChartCard`.

## Open questions

None.
