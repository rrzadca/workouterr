---
spec: spec.md
status: approved
---

# Plan: 129. Sessions volume chart

## Approach

- **The same four layers as the exercises chart, side by side with it**: a pure rule in the domain, an endpoint that reads the sessions and calls it, a
  card that makes the request, and the shared `ChartCard` that draws it. Nothing new is needed in the drawing.
- **An endpoint of its own**, `GET /api/progress/session-volumes`. Rejected: more fields on `/api/progress/volumes`, where one failed or slow answer would take
  both cards with it, and picking a year on one card would load the other's lines too.
- **The sets travel to C# and are added up there**, as on the exercises chart. A year is about 150 sessions of 25 sets, a few thousand small rows. Rejected: a `SUM` in
  SQL, as the history's list does. It is exact too (`numeric`), but the rule would then be in a query, where the domain cases can't reach it.
- **"Is there anything ever?" is a second, small query**, asked only when the period has no line. Rejected: reading the whole history every time, as the distance charts do; they
  need it to name every sport ever done, this chart doesn't.
- **Two pieces that both volume charts need are moved out and shared**, instead of copied: the narrowing of the sessions by UTC (API), and "the lines by name, each with the look of its
  place" (web).

### Checked before writing this (2027-01-01)

- `Volume.Of`, the exercises chart's sum, **throws on a set without a weight or reps**. That is right for one WEIGHT_REPS exercise and wrong for a whole session, which can hold a
  plank. So this chart needs a sum that skips such sets.
- Only WEIGHT_REPS sets hold both a weight and reps, so "has both" gives the same number as the history's SQL and the session's answer.
- `Intl.NumberFormat` with the unit `kilogram` and 2 decimals writes "4,520.5 kg" in English and "4520,5 kg" in Polish, as the spec has it. The details dialog writes the same number
  without the thousands separator ("4520.5 kg"). The end-to-end test uses a weight below 1000 kg, where both texts are the same.
- The demo has 12 sessions, on 12 different days of the last 26, all of one plan: 12 points at 3 months.

## Changes

### Domain (through the `domain-rule` skill)

- `contracts/domain-cases/sessions-volume-chart.json`, new, run by C# only.
- `Charts/Volume.cs`: `Volume.WeightLifted(sets)`, Σ weight × reps of the logged sets that have both. Beside `Of`, which stays as strict as it is.
- `Charts/SessionsVolumeChartRules.Lines(from, to, sessions)`:
  - in: `PlanSession(PlanId, Date, RoutineName, Sets)`, in the order done;
  - out: `PlanLine(PlanId, Points)`, each point a `SessionsVolumePoint(Date, WeightLifted, RoutineNames)`, oldest first;
  - the days outside are dropped, then the sessions that lifted nothing, then the rest is grouped by plan and by date. A plan left without a session has no line. On one date the
    weights are added up and each routine is named once, in the order done.

### API (through the `api-change` skill)

- `Features/Progress/SessionsVolumeChartEndpoint.cs`, `GetSessionsVolumeChart`: `today` and a `period` or a `year`, read by `ChartRange` like the other charts, so the 400s are the same.

  ```json
  { "lines": [ { "planId": "…", "name": "Winter", "isArchived": false,
      "points": [ { "date": "2026-12-14", "weightLifted": 4520.5, "routineNames": ["Push day"] } ] } ],
    "hasSessions": true }
  ```

  - The query: the user's finished sessions with a plan entry, **joined** to `PlanEntries` for the plan's ID, removed entries included, with the logged sets of every exercise. Then the
    names and the archived flag of those plans, as they are now.
  - `hasSessions`: true with a line. Without one, an `EXISTS` over the whole history: a finished session of a plan with a logged set whose weight and reps are both above 0.
  - `routineNames` is a list, though it nearly always has one name: joining them into a text is the client's work.
- `SessionDates`: an extension method on the query, `StartedAround(from, to)`, with the "a day wider on each side" narrowing that `VolumeChartEndpoint` has today. Both volume endpoints use it. The
  history and the year summary keep their own code: this task doesn't touch them.
- No migration and no configuration. The index on the user and the start already serves the query.

### Web

- `charts/chart-format.ts`: `weightLiftedScale` (kg from 0, no change in percent, so neither the box nor the table has that column) and `formatWeightLifted` (exact, up to 2
  decimals).
- `progress/named-lines.ts`: `namedLines(...)`, pure, moved out of `VolumeCard`: sorts by name in the language on screen, adds "(archived)", gives each line the look of its place.
- `progress/sessions-volume-card/`: `SessionsVolumeCard`, built like `DistanceCard`: its own `ChartChoice('THREE_MONTHS')`, the last answer kept while another loads, and nothing rendered once
  the answer says `hasSessions: false`. The routine is the point's `detail`, which `ChartCard` already puts under the row and in a column of the table.
- `progress.html`: the card right above `app-volume-card`, with `today` and `years`.
- Translations: `progress.volume.title` changes; `progress.sessionsVolume` is new:

  | Key          | English                                                          | Polish                                                                 |
  | ------------ | ---------------------------------------------------------------- | ---------------------------------------------------------------------- |
  | title        | Sessions volume                                                  | Objętość treningów                                                     |
  | subtitle     | Weight × reps of all sets in each session of a training plan.    | Ciężar × powtórzenia ze wszystkich serii każdego treningu z planu.     |
  | line         | Plan                                                             | Plan                                                                   |
  | routine      | Routine                                                          | Rutyna                                                                 |
  | weightLifted | Weight lifted                                                    | Podniesiony ciężar                                                     |

### End-to-end

- `fixtures.ts`: `createPlan`, moved out of `next-training.spec.ts`, and an optional plan entry for `saveFinishedSession`.
- `progress.spec.ts` and `demo.spec.ts`: the old card's new name, and the new tests below.

### Docs

- `project-scope.md`: the spec's Scope changes. Its other mentions of "the volume chart" (demo accounts, the exercise's option, the chart library) say which one they mean.
- `api/CLAUDE.md` (the endpoint and the rule), `web/CLAUDE.md` (the card), `features/charts/CLAUDE.md` (the seventh scale), `docs/design/README.md`.

## Tests

Each is written first and seen failing. "Cases" are in `sessions-volume-chart.json`, run by `SessionsVolumeChartTests`.

| Criterion    | Test                                                                                                                          | Where                                |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| AC-1         | the title in both languages; the existing tests with the new name                                                             | `volume-card.spec.ts`, `progress.spec.ts` (unit and e2e), `demo.spec.ts` |
| AC-2, AC-3   | cases: A, B, A, B on one line, given out of date order; two plans, two lines                                                  | cases                                |
| AC-4         | cases: a session of 0 between two others; a plan with only such sessions                                                      | cases                                |
| AC-5         | cases: all four kinds of set, logged and not, 0 reps; 20.25 × 3 + 62.5 × 7                                                     | cases                                |
| AC-6         | cases: two sessions on a day, of two routines and of the same one                                                             | cases                                |
| AC-7         | a hidden exercise, a swap and an extra; the point equals `weightLifted` from `GET /api/sessions` and `GET /api/sessions/{id}`   | `SessionsVolumeChartEndpointTests`   |
| AC-8         | one in progress and one without a plan, beside one that counts                                                                | the same                             |
| AC-9, AC-10  | either side of midnight, in Warsaw and New York: a period's first Monday, and both ends of a year                             | the same                             |
| AC-11        | a plan renamed, one archived, an entry removed after its session                                                              | the same                             |
| AC-12, AC-13 | another user and no login; every wrong query of the exercises chart's tests, with the same field named                        | the same                             |
| AC-14        | a set edited, then the session deleted                                                                                        | the same                             |
| AC-15        | `hasSessions` with sessions only outside the period, with none, with only unplanned ones, and with only ones that lifted nothing | the same                          |
| AC-16        | the path added to the tests of `period` and `year`; the document's diff read                                                  | `OpenApiDocumentTests`, `check-openapi.sh` |
| AC-17        | the order, looks and "(archived)"; the order by the language's rules alone                                                    | `sessions-volume-card.spec.ts`, `named-lines.spec.ts` |
| AC-18        | the box and the table in both languages, a date of its own when earlier, two routines; the formatter alone                    | `sessions-volume-card.spec.ts`, `chart-format.spec.ts` |
| AC-19        | the first request, 1 year, a year and back; both messages for nothing there                                                   | `sessions-volume-card.spec.ts`       |
| AC-20        | no card without sessions; a failed load, "Try again", and the other cards untouched; the card's place on the page             | `progress.spec.ts` (unit)            |
| AC-21        | a session of a plan started, logged and finished in the app; its details and the box show the same weight                     | `e2e/progress.spec.ts`               |
| AC-22        | two plans and two routines with names of 100 characters, one plan archived: iPad both ways up, and a phone                    | `e2e/progress.spec.ts`               |
| AC-23        | one line named after the plan, with 12 points; the same on the page in both languages                                         | `DemoAccountTests`, `e2e/demo.spec.ts` |

Every test of `progress.spec.ts` (unit) ends by checking that no request was left unanswered, so each has to answer the new one too. Its `open()` helper will do that, with "no sessions",
unless a test gives its own answer.

## Order of work

1. **Rename the old chart**: the two texts and the tests that find it.
2. **Domain**: the cases and a rule that answers nothing, so they fail; then the rule. `dotnet test --project tests/Workouterr.Domain.Tests`.
3. **API**: `StartedAround` first, with the existing tests green; then the new endpoint's tests and the endpoint. `dotnet test`.
4. **The contract**: the document's diff only adds; regenerate the client; `npm run lint`, `npm run build`, `npm test -- --watch=false`. Nothing uses it yet.
5. **The shared web pieces**: `namedLines` moved with `VolumeCard`'s spec unchanged, then the scale and the formatter.
6. **The card** and its place on the page.
7. **End-to-end**, the whole `npm run e2e`, as other specs open this page too.
8. **The scope and the notes**, then every check of both sides again, with `check-openapi.sh` and `check-api-client.sh`.

## Deploy and risks

- **Old and new at once.** The endpoint is an addition, so an open tab doesn't notice. A new page that reaches the old API during the deploy gets a 404: this card says it couldn't load and offers "Try
  again", and the others work. A rollback needs nothing, as nothing is stored.
- **`VolumeChartEndpoint` and `VolumeCard` are edited** to share code. They must behave as before: their tests stay as they are, but for the title.
- **Many plans in one period.** The box has room for about seven lines, or six with a routine under each. More would take seven plans used within a year; the box would then reach over the legend. Accepted,
  like the repeated looks in the spec.
- **The page is one card longer**, and sends one request more when it opens.
- No session screen is touched, so `/ipad-check` isn't due.

## Small choices

Not in the spec; approved by the owner with the plan (2027-01-01):

- The routine in the box has **the name it had that day**, which the session stores, as in the history and its details. The plan has its current name, as the spec says.
- Two sessions of the same routine on one day name it once.
- The subtitle and the table's headings, as in the table of translations above.
- The drawing is as high as the exercises chart's, so the page's charts look alike.

## Open questions

None.
