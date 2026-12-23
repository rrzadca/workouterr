---
spec: spec.md
status: approved
---

# Plan: 75. Distance charts of rides and of walks and runs

## Approach

- **The layers of task 74.** The domain adds up exact metres, the API picks the activities, the browser draws. The browser
  never adds distances.
- **An endpoint per chart, one handler**: `GET /api/progress/distances/bike` and `/on-foot`. Each card asks for its own
  period and fails alone (AC-17), so one answer for both charts would be fetched twice and half thrown away. Rejected:
  one address with `?chart=`, which needs another enum read by hand and another 400.
- **One query, over the user's whole history of the chart's sports, in every period.** The legend needs every sport ever
  done and the points the first distance ever, so a narrowed query would need a second one beside it. It reads three
  columns of the activities with a distance; the owner has 1,159 activities in all. The rule cuts the period.
- **The rule makes all the lines of a chart at once**, not one like `VolumeChartRules`: they share their first week or
  month (AC-4).
- **The answer says whether its points are weeks or months** (`step`). The browser can't tell from the period picked: the
  old points stay on screen while another period loads, and weeks would for a moment be named as months.
- **A line is named by its sport type, as text** (`Ride`), as activities already are. The browser skips one it doesn't
  know, so a line added later doesn't break an open tab. As an enum, it would refuse the whole answer.
- **The date sent by the device is held to the latest date there is on Earth.** Zeros fill every month up to `today`, so
  All with the year 9999 would answer about 96,000 points a line, and anyone can open a demo. It is lowered silently, not
  refused, so a device with a wrong clock still gets its chart.
- **The drawing gets a scale.** What is now fixed as "a change in %" becomes one object a page gives: the value of a
  point, the axis, its labels, and the text of a change, or none. Without a change, the box and the table have no such
  column. Rejected: a second chart component (two copies of the tap, the box and the themes); a `changePercent` of 0
  in the distances (a false value in the contract).

### Checked before writing this

A throwaway script, outside the repository, drew the date axis with the app's ECharts at 700 and 311 px:

| Question                                    | Answer                                                                             |
| ------------------------------------------- | ---------------------------------------------------------------------------------- |
| Do today's axis settings suit months?       | No: with two months, "Nov 2026" is written up to eight times                       |
| Does a step of at least 28 days fix it?     | Yes: "Nov 2026", "Dec 2026"; a single month has one label; 13 and 60 months are fine |
| Do the weeks need anything?                 | No. As on "Volume", a label can fall between two points; the box names the week    |

Read in the code: the demo's first ride is 27 days old and the next 20, its first run 23 and the next 16. Each pair is 7
days apart, so on any weekday the first point is 42.6 km of rides and 5.2 km of runs, which AC-20 can rely on.

## Changes

**Domain** (through the `domain-rule` skill)

- `contracts/domain-cases/distance-chart.json`: input `step` (`WEEK`, `MONTH`), `from` (null for All), `today`, `distances`
  (`sport`, `date`, `meters`, any order); expected lines, each `sport` and `points` (`date`, `kilometers`).
- `Charts/DistanceChartRules.cs`: `Lines(step, from, today, distances)`.
  - A point's date is the Monday or the 1st. The points run from the later of `from`'s and the first distance's week or
    month to `today`'s, zeros included. Distances after `today`'s week or month are dropped first.
  - A sport with no distance in the period is a line without points; one with none at all is no line.
  - The rounding: the sum, then km to one decimal, halves away from zero, at least 0.1 when above 0.
- The Monday comes from `BodyWeek`, as for the volume chart.

**Database**: nothing. The index on the user and the local start serves the query.

**API** (through the `api-change` skill)

- `Features/Progress/DistanceChartEndpoints.cs`: the two addresses (`GetBikeDistanceChart`, `GetOnFootDistanceChart`), and
  the table of each chart's lines with their sport types, the one place that puts trail and virtual runs in `Run`.
- The query: the user's activities with one of those types and a distance above 0; type, stored local start, metres.
- The answer, `DistanceChartResponse`: `step` and `lines`, in no order; a line has `sportType` and `points` (`date`,
  `kilometers`).
- `Infrastructure/Charts/ChartPeriod.cs`: "the same day 3 months or a year ago" comes out of `FirstMondayOf` into a function
  both use, so 3 months starts on the same Monday on every chart.

**Web**

- `features/charts/`:
  - `ChartPoint` keeps only its date. `ChartScale` is new: a point's value, the axis for the values, its labels, the text
    of a change or null, and whether the dates are months (their labels, and the 28-day step).
  - `changeScale` holds what is there today, and Measures and "Volume" pass it. `distanceAxis` starts at 0 and ends on the
    first whole step above the longest total.
  - `ChartCard` also takes how to write the tapped date; without it, the date as today.
  - The new names: `ChangesChart` (`app-changes-chart`) becomes `LinesChart` (`app-lines-chart`), `changes-format.ts`
    `chart-format.ts`, and the test IDs `changes-box` and `changes-drawing` `chart-box` and `chart-drawing`.
- `features/progress/distance-card/`: one component, used twice. The page gives it the chart; a table in
  `distance-lines.ts` gives the address, the texts, and each line's sport type and look, in the legend's order.
  - It keeps the last answer while another period loads, as `VolumeCard` does.
  - Once an answer has no lines, it renders nothing. Its host is `display: contents`, so no empty gap is left.
  - The drawing has the height of "Volume": six rows fit there even with a date under each name, which these don't have.
- `progress.html`: the two cards between the others.
- `activities/activity-format.ts`: the text of a number of km comes out of `formatDistance`, so the chart and the history
  write it the same way. `core/utils/week.ts`: `monthTitle`, beside `weekTitle`.
- `en.json`, `pl.json`: titles, subtitles, "Sport", "This week", "This month". The sports' names are there already.

**End-to-end**

- `e2e/charts.ts`: the helpers take an optional card, as a page can now have several drawings. Calls without one stay.
- `demo.spec.ts`: the two flows of AC-20.

**Docs**: the spec's scope changes and `docs/design/README.md`; the notes in `api/CLAUDE.md`, `web/CLAUDE.md` and the
Charts, Activities and Demo files. Nothing on the server.

## Tests

Each is written first and seen failing.

| Criterion | Test                                                                                                              | Where                                        |
| --------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| AC-1 to 5 | one case or more each; the worked example is one                                                                  | `distance-chart.json`, `DistanceChartTests`  |
| AC-6      | an activity of every type in the table, a swim, a handcycle, one without a type; every type is one the app knows   | `DistanceChartEndpointTests`                 |
| AC-7      | no distance and 0, alone and beside a real one                                                                    | `DistanceChartEndpointTests`                 |
| AC-8      | a sport done only before the period, one never done                                                               | `DistanceChartEndpointTests`                 |
| AC-9      | Sunday 23:30 and the 31st at 23:30, west of Greenwich; Monday 00:30 east of it                                    | `DistanceChartEndpointTests`                 |
| AC-10     | a ride from each source in one week                                                                               | `DistanceChartEndpointTests`                 |
| AC-11     | the first day in and the one before out, for each period; later this week in, next week out                       | `DistanceChartEndpointTests`                 |
| AC-12     | unknown period, no period, no date; no login; two users; the years 1 and 9999 answer, the last without extra points | `DistanceChartEndpointTests`, `scripts/check-openapi.sh` |
| AC-13     | both charts' legends, with a sport that has no points; a line the app doesn't know is skipped                     | `distance-card.spec.ts`                      |
| AC-14     | the box of a past and of the current week and month; closed by a second tap and by another period; weeks stay named as weeks while months load | `distance-card.spec.ts`    |
| AC-15     | the axis for 0.1, 50, 64 and 1,240 km; its labels drawn; two months labelled once each                            | `chart-format.spec.ts`, `lines-chart.spec.ts` |
| AC-16     | one line, one point, nothing in the period, no sport                                                              | `distance-card.spec.ts`                      |
| AC-17     | each distance card failing alone, and what "Try again" and another period ask for                                 | `progress.spec.ts`                           |
| AC-18     | every point in the table, three columns                                                                           | `distance-card.spec.ts`                      |
| AC-19     | the Measures and "Volume" specs, their diff read: names and set-up only; one import of `echarts`, by search        | `measures/`, `volume-card/`, `e2e/`, `npm run build` |
| AC-20     | the demo's lines in the API; then the whole flow, twice, tapping the first week, on an iPad and a phone            | `DemoAccountTests`, `e2e/demo.spec.ts`       |
| AC-21     | six lines with zeros, both themes, by eye                                                                         | manual, before the merge                     |

## Order of work

Each step ends with every check of the side it touches passing.

1. **The names**: only renames, so its diff is quick to read.
2. **The scale**: the drawing and the card take it; Measures and "Volume" pass `changeScale`. Nothing changes on screen
   (AC-19).
3. **The rule**: the cases, then `DistanceChartRules` (AC-1 to 5).
4. **The endpoints**: the shared start of a period, the two addresses, the demo's test; the client regenerated (AC-6 to 12).
5. **The cards**: the distance scale, the texts, `DistanceCard`, the page (AC-13 to 18).
6. **Whole flow**: end-to-end tests, the scope and the notes, every check of both sides, the look in both themes (AC-20,
   21).

## Deploy and risks

- **No migration and no configuration.** The endpoints are new, so an open tab keeps working, and going back to the old
  images needs nothing.
- **Measures and "Volume" are the most at risk**: steps 1 and 2 change the drawing under them. That is why they come
  first, with those pages' tests as the proof.
- **The page makes two more requests**, each over the user's whole history of those sports. If one is ever slow, SQL can
  add up per day before the rule does, without a change in the contract.
- **Six lines with many zeros lie on each other at the bottom.** Only the eye can judge it (AC-21). The demo has one line
  on the bike chart, so the check needs made-up rides of all six types in a local database.
- **The session screen isn't touched**, so `/ipad-check` isn't due.

## Decisions

- 2026-12-23, Q1: the shared chart's names lose "changes", as distances aren't changes: `LinesChart`, `app-lines-chart`,
  `chart-format.ts`, and the test IDs `chart-box` and `chart-drawing`. Accepted: the Measures and "Volume" specs change
  where they look for the drawing, though not what they expect. Rejected: keeping names that would mislead from now on.

## Open questions

None.
