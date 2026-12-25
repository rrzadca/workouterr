---
spec: spec.md
status: approved
---

# Plan: 91. Fitness, fatigue and form chart

## Approach

Two pure rules in the domain (the load of one training; the three numbers of every day), one endpoint that reads the whole
history and runs both, two new columns on the user, and one more card on the shared `ChartCard`.

- **Two rules, not one.** The load needs a sport, a time and a heart rate; the three numbers need only a load per date. Apart,
  each has short cases that can be checked by hand, and the endpoint keeps the loads it needs for the box.
- **`double` for the loads and the averages**, as e^x has no exact decimal. A tie (exactly .5) can only come up in fitness,
  right after a value that is a whole number, and there a `double` is exact when the step is written
  `value + (load - value) / 42`. The heart rate's fraction and the estimated maximum are worked out in `decimal`, as their
  inputs are decimals.
- **One request for the card**: the points, each day's trainings and whether a resting heart rate is stored. The hint then
  always fits the numbers beside it, like `hasHeight` for the BMI.
- **The shared chart learns three small things**: a line drawn by its stroke, extra rows in the box, and which dates the
  table has. Each is optional, so the cards that exist pass nothing new and look as before.

## Changes

**Domain** (`domain-rule` skill), a new folder `Load/` in `Workouterr.Domain`

- `contracts/domain-cases/training-load.json`: one training and the user's details → its load.
- `contracts/domain-cases/fitness.json`: loads by date, the period's first day and today → a point per day.
- `TrainingLoadRules.Of(training, details)`: the formula, the table of sports, the gym's fraction and cap, the estimated
  maximum. A training has its kind of input (gym or sport type), date, seconds and average heart rate.
- `FitnessRules.Points(from, today, loads)`: adds up each date, drops those after today, starts at the first date with a load
  above 0, steps through every day, and returns those from `from` on.
- `Gender` moves from `Features/Users` to the domain, like `MuscleGroup`, as a rule now needs it. Its names in the database
  and the contract stay the same.

**Database**

- `User.RestingHeartRate` and `User.MaxHeartRate`, nullable whole numbers. Migration `AddHeartRates`: two nullable columns,
  so existing rows need nothing.

**API** (`api-change` skill)

- `UpdateBodyDetailsRequest`: the two fields with their limits and `Has…` flags; `SettingsResponse`: the two, optional. The
  export has them through the settings.
- `Features/Progress/FitnessChartEndpoint.cs`: `GET /api/progress/fitness?today=&period=` (`GetFitnessChart`) answers
  `{ hasRestingHeartRate, days: [{ date, load, fitness, fatigue, form, trainings: [{ name, kind, load }] }] }`, `kind` being
  `SESSION` or `ACTIVITY`, trainings by start time. No load ever: no days.
  - Sessions: finished ones, dated by `SessionDates.LocalStartDate`, named by their routine, with whether any set is logged.
    Activities: by `LocalStartedAt`. Only the columns the rule needs are read.
  - `period` is the shared `ChartPeriod`, so `ALL` works here too, though the app doesn't offer it.
- `NoLaterThanOnEarth` moves from `DistanceChartEndpoints` to `LatestDate`, for both: here too, a `today` in the year 9999 would
  answer millions of days.

**Demo**

- `demo-template.json`: a resting heart rate of 60 and a maximum of 185, and one more walk, 386 days ago. The period can start
  372 days back, and the oldest activity today is 358 days old, so AC-27 would fail. A walk, not a ride: a ride that old would
  add a third bar to "Bike distance by year" early in January.

**Web, shared chart** (`features/charts/`)

- `ChartLine.stroke` (optional: thick, thin or dashed). With it, `LinesChart` draws no markers, only a round
  dot when the chart has a single day, and `LineMarker` shows a short
  piece of the line, wider than a marker so the dashes can be seen.
- `ChartCard`: `describeDay` (optional) gives more rows for the box, a text and a value each; `isInTable` (optional) picks the
  table's dates; a slot `chartHint` under the subtitle.
- `chart-format.ts`: `loadScale`, whole numbers without a unit, from 0 or the whole step below the lowest form, to the first
  whole step above the highest value.

**Web, pages**

- `features/progress/fitness-card/`: the request, the three lines, the box's trainings (up to four, else three and "N more"),
  the table's Sundays and today, the hint's link to `/settings`. It keeps the last answer while another period loads, and
  renders nothing without days. First in `progress.html`.
- `BodyDetailsCard`: two fields, checked with the generated schema, sent with the rest.
- `en.json`, `pl.json`: the card's texts, the plural of "N more", the two fields and their errors, the card's new description,
  the consent's sentence. `legal/{en,pl}.json`: the texts from the spec. `legalVersion`.

**End-to-end**: a new test per language and theme in `progress.spec.ts`. The tests there that use the page's only drawing,
and the one that expects a single card, name their card instead, as a session now brings a second one.
`demo.spec.ts`: 63 activities instead of 62.

**Docs**: the spec's Scope changes in `project-scope.md`; the notes in `api/CLAUDE.md`, `web/CLAUDE.md` and the `CLAUDE.md` of
Demo, Activities, Charts and Settings; `docs/design/README.md`.

Not touched: server configuration, Garmin's sync, the Strava import, the TypeScript domain library.

## Tests

The API's are under `api/tests/`, the web's under `web/projects/workouterr/src/app/features/`.

| Criterion    | Test                                                                                      | Where |
| ------------ | ----------------------------------------------------------------------------------------- | ----- |
| AC-1         | A case per row of the first table                                                         | `training-load.json`, run by `TrainingLoadTests` |
| AC-2         | No average, 0, no resting, no maximum nor year; every sport of the table; another; none   | `training-load.json` |
| AC-3         | Moving time missing and 0; neither time                                                   | `training-load.json` |
| AC-4         | 1:59:59, 2:00:00, 5 h; Weight Training with and without a heart rate; no logged set       | `training-load.json` |
| AC-5         | One year of birth, two activity years; with a maximum; an estimate of exactly .5 (age 35: 183.5 → 184) | `training-load.json` |
| AC-6 to 9    | The second table; two on a day; empty; only 0; older than the period; the same date in both periods; weeks off; after today; a fitness of exactly .5 | `fitness.json`, run by `FitnessTests` |
| AC-10, 11    | Points, trainings and sums, one in progress; 23:30 in New York, 00:30 in Warsaw           | `FitnessChartEndpointTests` |
| AC-12, 13    | The answer after each change; two users; 401; unknown period; `today=9999-12-31`          | `FitnessChartEndpointTests` |
| AC-14, 15    | The limits and just outside them; clearing one; an older client's body                    | `BodyDetailsTests` |
| AC-16        | The export's settings; deletion; the logs of a save and of a chart request                | `ExportEndpointTests`, `AccountDeletionTests`, `BodyDetailsTests`, `FitnessChartEndpointTests` |
| AC-17        | The document's diff only adds; settings without the fields still parse                    | `check-openapi.sh`, `check-api-client.sh`, `body-details-card.spec.ts` |
| AC-18        | First on the page, line order, 1 year, the other period, no card without days             | `progress.spec.ts`, `fitness-card.spec.ts` |
| AC-19        | The axis with a negative form, only positive values, all 0                                | `chart-format.spec.ts` |
| AC-20        | One, four and five trainings, a day off, a negative form                                  | `fitness-card.spec.ts` |
| AC-21        | No markers, widths and dashes in the drawing; one day: a dot a line, two days: none; the pieces in the legend and the box; the specs of the other charts pass unchanged | `lines-chart.spec.ts`, `line-marker.spec.ts`, `chart-card.spec.ts` |
| AC-22        | Sundays and today; today a Sunday, once                                                   | `fitness-card.spec.ts` |
| AC-23        | A 500 on this request only, then "Try again"                                              | `progress.spec.ts` |
| AC-24, 29    | The sentence in both languages; the hint with and without a resting heart rate, its link  | `fitness-card.spec.ts` |
| AC-25        | Shown, sent, cleared, each wrong value, the new description                               | `body-details-card.spec.ts` |
| AC-26        | The new texts are there, "no profiling" and "nie profilujemy" are not                     | `legal-page.spec.ts`, `consent.spec.ts` |
| AC-26        | `legalVersion` is the day of the deploy                                                   | by hand, before the merge |
| AC-27        | Every creation day of a common and a leap year: a load by the period's first Monday; a real demo's answer has every day of both periods | `DemoTemplateTests`, `DemoAccountTests` |
| AC-28        | A session and rides, tap, box inside the card, then a resting heart rate in Settings      | `e2e/progress.spec.ts` |

## Order of work

Each step starts with its failing tests and ends with the checks of the side it touches green.

1. **The load**: `Gender` moves, `training-load.json`, `TrainingLoadRules`.
2. **The three numbers**: `fitness.json`, `FitnessRules`.
3. **The two heart rates in the API**: columns, migration, request, settings, export; then the contract and the client.
4. **The endpoint**: its tests, the endpoint, the contract and the client again.
5. **The demo**: its details and the walk; the count in `demo.spec.ts`.
6. **Settings**: the two fields and the description. The description names the chart, so steps 6 to 9 ship together.
7. **The shared chart**: strokes, the box's rows, the table's dates, the hint's slot, `loadScale`. Nothing on screen changes.
8. **The card**: its spec, the component, its place. Every test of `progress.spec.ts` (unit) now also answers its request.
9. **The legal texts** and the consent's sentence.
10. **Whole flow**: the end-to-end tests, the changed ones too.
11. **Docs**, then every check of both sides once more and `npm run e2e` in full.

## Deploy and risks

- **Migration**: two nullable columns, no rewrite of the table, run before the new API starts. The old API ignores them, so a
  rollback of the images needs no rollback of the database.
- **During the deploy**, a new page that reaches the old API gets a 404 on this card alone, and "Try again" works later. An
  older tab leaves the two fields out, which keeps them.
- **Consent**: everybody is asked again after the deploy. Set `legalVersion` on the day of the merge: the API refuses a date
  more than a day ahead, and then nobody gets past the consent page.
- **Before the merge**, count the real accounts on the server. The spec's "no email, no 14-day wait" holds only while the
  owner's is the only one.
- **The whole history on every request**: a few columns of some thousand rows, and one cheap step a day. A year's answer is
  the largest of the charts, and Caddy compresses it. Look at its time on the server once.
- **By eye, by the owner**: the three strokes in both themes, and whether the numbers feel right with real data.
- **iPad checklist**: not due, as the session screen doesn't change.

## Tried before writing

- The installed ECharts draws 372 daily points without markers as one path a line, with the widths and the dashes. Its date
  labels don't repeat at 330, 700 and 900 px.
- The spec's worked examples were worked out again with a separate script, and all match. So was the 372 days.

## Decisions

- 2026-12-25 (Q1): on the first day of a history, when the chart has a single day, each line is a round dot in its colour, as one
  point without a marker draws nothing. The dots are gone on day two. The spec's text and AC-21 say so now. Rejected: an empty
  drawing; no card until the second day.

## Open questions

None.
