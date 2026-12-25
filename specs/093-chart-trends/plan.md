---
spec: spec.md
status: approved
---

# Plan: 93. Trends on the FTP, yearly distance and weight charts

## Approach

One small rule fits the line. Each chart's own rule says which points count and how the ends are rounded. The browser gets the
two ends ready, and the shared card takes them as something of its own beside the lines.

- **The fit gives fractions, not decimals.** With the sums kept exact, each end is one numerator over one denominator. It is
  divided once and rounded once, also for the weight's %, which comes from the same fraction and not from the rounded kg
  (AC-4). Working with a mean and a slope instead would divide twice and round a number that is already inexact.
- **The rules take the points as shown.** The line is fitted to the rounded values the chart draws, so anyone can check it from
  the screen, as with the changes in %.
- **The trend is an input of `ChartCard`, not a line.** A line is in the box, in the table and among the dates a tap finds, and
  is smoothed. Kept apart, the trend stays out of all four without an exception anywhere.
- **The axis gets the ends' heights as a second argument.** The existing calls and their tests stay as they are.
- **ECharts cuts the km trend at 0.** Its lines are clipped to the drawing unless told otherwise. Tried with the installed 6.1.0:
  the line from 750 to −150 km is cut one pixel below the axis. The app needs no code for the crossing.

## Changes

**Domain** (`domain-rule` skill)

- `Charts/TrendRules.cs`, new: `Fit(points)` takes a whole-number position and an exact value for each point, oldest first, and
  gives the two ends as `ExactValue` (numerator and denominator), or null for fewer than three points. Positions count
  from the first one, which keeps the sums small.
- `Charts/Change.cs`: `PercentSince` also for an `ExactValue`.
- `FtpRules.Trend(points)`: those with a W/kg, by day; two decimals.
- `BodyChartRules.Trend(points)`: the weight's points, by day, in kg to one decimal, and in % since the first point.
- `DistanceChartRules.YearsTrend(today, years)`: the years before today's, by year; one decimal, without the least 0.1 km that a
  bar has, and below 0 when the line is.
- Four new case files: `trend.json` (the fit), `ftp-trend.json`, `weight-trend.json`, `yearly-trend.json`. The last three have
  the same input as the chart's own file, so they prove the whole way from entries to ends. No existing file changes.

**API** (`api-change` skill)

- `GET /api/body/ftp/chart`: `trend`, with `from` and `to`, each a `date` and `wattsPerKilogram`.
- `GET /api/body/chart`: `weightTrend`, whose ends are the chart's own points (`date`, `value`, `changePercent`).
- `GET /api/progress/distances/bike/years`: `trend`, whose ends are the chart's own years (`year`, `kilometers`).
- Each is the last property of its answer, with `= null`: optional in the document, and sent as null without a trend. No new
  query: all three are worked out from the points already read.

**Web, shared chart** (`features/charts/`)

- `chart-line.ts`: `ChartTrend`: its name, its look, its two ends (`date` and `height`) and the sentence for screen readers. The
  axis of a `ChartScale` takes the ends' heights too; all four axes count them, the loads' as well, so no chart can ignore them.
- `line-looks.ts`: `trendLook(look)` gives a line's look the existing `dashed` stroke (2 pixels, as "form" has), and
  `barTrendLook` is the grey one over the bars.
- `tokens.css`: `--chart-total-trend` in both themes, and its Tailwind colour (Decisions, Q1).
- `LinesChart`: an input `trend`, null by default, drawn as a series of its own: two points, not smoothed, no markers, clipped,
  after the lines and so over them. The dates of taps and of the date axis still come from the points alone.
- `ChartCard`: an input `trend`, null by default: the legend's last row, the sentence before the hidden table, and passed on to
  the drawing.

**Web, pages**

- `FtpCard`, `ChangesCard` and `YearlyDistanceCard` turn the answer's field into a `ChartTrend`. A null and a missing field are
  the same to them. The yearly card writes an end below 0 as 0 km, but draws the real one.
- **`ChangesCard` picks the five lines from the answer.** Today it hands the whole answer to `ChartCard`, which reads every
  property as a line, so the new one would break the card.
- `en.json`, `pl.json`: `charts.trend` ("Trend", "Trend"), `charts.trendSentence` ("Trend: from {{from}} to {{to}}.", "Trend: od
  {{from}} do {{to}}."), `measures.changes.weightTrend` ("Weight trend", "Trend wagi").

**End-to-end**: a test per language and theme in `measures.spec.ts` (weight and FTP) and in `progress.spec.ts` (years), with a
`drawnTrend` step in `charts.ts`, which finds the dashed path; the demo's two trends in `demo.spec.ts`.

**Docs**: the spec's Scope changes in `project-scope.md`; `docs/design/README.md`; the notes in `api/CLAUDE.md`, `web/CLAUDE.md`,
`features/charts/CLAUDE.md` and `features/measures/CLAUDE.md`.

Not touched: the database, server configuration, the demo's data, the export, the legal texts.

## Tests

The API's are under `api/tests/`, the web's under `web/projects/workouterr/src/app/features/`.

| Criterion | Test                                                                                       | Where |
| --------- | ------------------------------------------------------------------------------------------ | ----- |
| AC-1      | Rising, falling, all equal                                                                 | `trend.json`, run by a new `TrendTests` |
| AC-2      | The worked example, from watts and weights to 3.02 and 3.21                                | `ftp-trend.json`, `FtpTrendTests` (new) |
| AC-3      | None, one, two and three points                                                            | `trend.json` |
| AC-4      | An end on an exact half, above and below 0; a weight whose % differs when taken from the rounded kg | `trend.json`, `weight-trend.json` |
| AC-5      | Four results, one without a weighing; three, one without: none                             | `ftp-trend.json` |
| AC-6      | The worked example, with the current week's Saturday ahead of today                        | `weight-trend.json`, `WeightTrendTests` (new) |
| AC-7      | The worked example; two whole years and the current one; a year without a ride             | `yearly-trend.json`, `YearlyTrendTests` (new) |
| AC-8      | 900, 0 and 0 km                                                                            | `yearly-trend.json` |
| AC-9      | Three points, two and none on each answer; the null is in the JSON                         | `FtpEndpointTests`, `BodyChartEndpointTests`, `DistanceChartEndpointTests` |
| AC-10     | An older entry that would turn the trend, outside the period and inside a longer one       | `FtpEndpointTests`, `BodyChartEndpointTests` |
| AC-11     | Another user's entries and rides; the existing 401 tests                                   | the same three |
| AC-12     | The existing tests with unchanged expectations; the document's diff read by hand           | the same three, `check-openapi.sh`, `check-api-client.sh` |
| AC-13     | The drawn path: two ends where the values are, straight, dashed, no markers, after the lines and bars; the lines' curves unchanged | `lines-chart.spec.ts` |
| AC-14     | An end above and one below every point on the %, W/kg and km axes; the clip's edge at 0 km  | `chart-format.spec.ts`, `lines-chart.spec.ts` |
| AC-15     | With a trend, with null, without the field                                                 | `ftp-card.spec.ts`, `changes-card.spec.ts`, `yearly-distance-card.spec.ts`; the row's place in `chart-card.spec.ts` |
| AC-16     | The box and the table; a tap beside an end that isn't at the tapped point's height         | `chart-card.spec.ts`, `lines-chart.spec.ts` |
| AC-17     | The sentence in both languages, in each unit, and 0 km for −150                            | the three cards' specs |
| AC-18     | The existing tests of the other cards, unchanged                                           | `fitness-card.spec.ts`, `volume-card.spec.ts`, `distance-card.spec.ts` |
| AC-19     | The legend, the dashed path and the sentence, then none of them with two points; no sideways scroll; both viewports | `e2e/measures.spec.ts`, `e2e/progress.spec.ts` |
| AC-20     | Both trends in a new demo                                                                  | `e2e/demo.spec.ts` |
| AC-21     | Screenshots of the three charts in both themes, for the owner to judge                     | by hand, during the build |

Rides can't be deleted one by one, so for AC-19 the yearly test deletes the whole Strava archive and imports one with a year less.

The expected numbers of the case files are worked out by hand from the formula, not copied from the code's output. The spec's
examples were checked with a separate script while planning, and all agree.

## Order of work

Each step starts with its failing tests and ends with the checks of the side it touches green.

1. **The rules**: the four case files, the fit, then each chart's own rule. Nothing uses them yet.
2. **The API**: the endpoint tests, the three fields, the contract and the client. With them `ChangesCard`'s choice of the five
   lines, as the new client would otherwise break it.
3. **The shared chart**: the axes, the drawing, the legend and the sentence. No card gives a trend yet, so nothing on screen
   changes.
4. **The three cards**: their texts, the token, the trends. The screenshots for AC-21.
5. **Whole flow**: the end-to-end tests.
6. **Docs**, then every check of both sides once more and `npm run e2e` in full.

## Deploy and risks

- **No migration and no configuration.** A rollback leaves nothing behind.
- **Tabs left open** drop the fields they don't know when they parse an answer (`zod.object`), so the old `ChangesCard` never
  sees `weightTrend`. A new page with an old API gets no field and shows no trend.
- **The likeliest mistake is a trend treated as a point**, in the box, the table or the tapped dates. Hence AC-16 on the shared
  card and on the drawing.
- **The dashes over the thick weight line** can be hard to see where the two nearly meet; accepted in the spec (Q7). AC-21 shows
  how much.
- **iPad checklist**: not due, as the session screen doesn't change.

## Decisions

Found while planning (2026-12-25):

- The API sends the rounded ends, so the drawn line can be off by half of the last decimal: up to about 3 pixels on the
  narrowest axis (-2% to +2%). The points are rounded, and off, in the same way, and the sentence and the line agree.
- Four case files rather than new fields in the existing ones: the FTP and weight files expect a plain list of points, and
  adding a trend would have meant rewriting every case.

From the owner's answer (2026-12-25), the recommendation:

- Q1: the grey of the yearly trend, `--chart-total-trend`, is `#576269` in the light theme and `#93a6ae` in the dark one, where the
  bars are already dark: a darker grey would vanish between them (a contrast of 1.1 with the card). Contrast with the bars and
  the card: 3.9 and 6.3 in the light theme, 3.4 and 6.3 in the dark one. Rejected: `#c6ced5` in the dark theme (louder than the
  bars it explains).

## Open questions

None.
