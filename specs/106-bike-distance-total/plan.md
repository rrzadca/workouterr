---
spec: spec.md
status: approved
---

# Plan: 106. Total distance on "Bike distances"

## Approach

The rule gives one more number, the API passes it on for the rides alone, and the shared card gets a place for it.

- **The rule adds up the days it already worked out.** `DistanceChartRules.Chart` has the exact metres of all sports by week or month
  (`metersTogether`) and the weeks or months shown (`starts`). The total is the sum of the first over the second, rounded once by
  `Kilometers`, so it counts what the bars count by construction. Rejected: adding up the bars, already rounded; and a second
  query, which could cut the days differently.
- **It is called `totalKilometers`.** The answer already has `totals`, the bars; a `total` beside it would be easy to mix up.
- **`ChartCard` gets an optional `total`**, a label and a text already written by the page. Without the input the header keeps
  today's classes, so the other cards can't change. Rejected: projected content (`<ng-content>`), as the header's layout must know
  whether the card has a total.
- **The total keeps its place while there is none.** The input tells "this chart has no total" (null) from "there is none now" (its
  text is null). In the second case the place stays, empty, or the title would get wider and the switch would move (AC-19).

## Changes

**Domain** (`domain-rule` skill)

- `contracts/domain-cases/distance-chart.json`: `totalKilometers` in every one of the 28 expected answers, null without a distance in the
  days shown; four new cases (AC-1 to AC-4); the file's description says what it is.
- `DistanceChartRules.cs`: `DistanceChart.TotalKilometers` (`decimal?`), without a default, so the strict case files must all state it.

**API** (`api-change` skill)

- `DistanceChartEndpoints.cs`: `DistanceChartResponse.TotalKilometers`, last and optional (`decimal? = null`), as `Totals` was added at task
  76. `hasTotals` decides on both.
- `contracts/openapi/workouterr.json` and `web/projects/api-client`: regenerated. The zod schema gets a `nullish` number.

No new query, no migration, no configuration.

**Web** (under `web/projects/workouterr/src/app/`)

- `features/charts/chart-card/`: the input `total` (`ChartTotal | null`, null at first), and in the header a `<dl>` with the label (`<dt>`)
  and the number (`<dd>`), never on two lines. Nothing while `failed()`. With a total the header is a grid, laid out by the width of the
  card (a container query), not of the screen, as the sidebar takes a part of it.
  The subtitle has a line of its own (Decisions, Q1).
- `features/activities/activity-format.ts`: `formatGroupedKilometers`, beside `formatKilometers`, over `formatGroupedDecimal`. `YearCard` uses it
  too, so both write thousands in one way.
- `features/progress/distance-card/`: the total from `lastAnswerOf`, so it changes together with the bars. It has a place only on a
  chart with a `totalKey`, whose text ("All rides", "Wszystkie jazdy") is the label. No new translation.

**End-to-end**: a new test in `progress.spec.ts`, in both languages and themes; `expectHeaderInsideCard` (`charts.ts`) also takes the total.

**Docs**: `project-scope.md` (the spec's Scope changes); `charts/CLAUDE.md` (the input `total` and its kept place); `web/CLAUDE.md` and
`api/CLAUDE.md` (the field, beside `totals`).

## Tests

| Criterion    | Test                                                                                                     | Where                                              |
| ------------ | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| AC-1, AC-2   | new cases: by weeks and by months, a ride on each side of both ends                                      | `distance-chart.json`, `DistanceChartTests`        |
| AC-3         | new case: rides on January 1 and December 31 of the year, and on the days beside them                    | the same                                           |
| AC-4         | new case: 10.04 km in each of three weeks: 10, 10, 10 and 30.1                                           | the same                                           |
| AC-5         | "A total above 0 that would round to 0 is 0.1 km" (20 m), and one ride of 40 m                           | the same                                           |
| AC-6         | the cases there are without a ride in the days shown: null                                               | the same                                           |
| AC-7         | new: 3 months, 1 year and a year, with a walk and another user's ride                                    | `DistanceChartEndpointTests`                       |
| AC-8         | "ThereAreNoTotals_…" gets the new field on both charts                                                   | `DistanceChartEndpointTests`                       |
| AC-9         | new: rides around New Year; the total beside the year's bar and the "This year" card                     | `DistanceChartEndpointTests`                       |
| AC-10        | new: the field is in the document and not required; the document's diff                                  | `OpenApiDocumentTests`, `check-openapi.sh`         |
| AC-11        | new: the texts in both languages, and the order title, total, switch; the formatter alone                | `distance-card.spec.ts`, `activity-format` spec    |
| AC-12        | new: a period, a year and back, each checked before and after its answer                                 | `distance-card.spec.ts`                            |
| AC-13, AC-14 | new: a year without a ride; the field null and left out, with the bars still drawn                       | `distance-card.spec.ts`                            |
| AC-15        | new: before the first answer, after a failed first one, and after a failed later one                     | `distance-card.spec.ts`                            |
| AC-16, AC-17 | new: `dt` and `dd`; no total on foot; a card without the input has neither the total nor its place       | `chart-card.spec.ts`, `distance-card.spec.ts`      |
| AC-18, AC-19 | new: 1 year, a year with rides, one without, and back; the parts' places compared at each size           | `e2e/progress.spec.ts`                             |

The end-to-end tests run on an iPad in both orientations. "One row" is checked in landscape only, as the spec says; in portrait the
switch goes under the title.

## Order of work

1. **Domain.** The field, always null, so the cases can be read and fail for the missing number. Then the cases, each total added up
   from its input by hand, not copied from the rule's answer; then the rule. `dotnet test --project tests/Workouterr.Domain.Tests`.
2. **API.** The tests, the field, the contract and the client. `dotnet test`; the web's lint, build and tests, as nothing uses it yet.
3. **The formatter**, with `YearCard` moved to it. Its spec stays as it is.
4. **`ChartCard`**, with its own spec. No page looks different.
5. **`DistanceCard`**.
6. **End-to-end**, `npm run e2e`.
7. **The scope and the notes**, then every check of both sides again, with `check-openapi.sh` and `check-api-client.sh`.

## Deploy and risks

- **Old and new at once.** An open tab's zod schema drops a field it doesn't know. The new page with the old API shows no total
  (AC-14). The order of the containers doesn't matter, and a rollback needs nothing.
- **The width in landscape.** The title has 120 px there, so it takes two lines. The place is 144 px wide, enough for "1,234.5 km"; "12,345.6 km" needs 1 px more, so the title's
  column changes by that much.
- **The other cards.** They share the header's template. Their specs and the end-to-end tests are the guard, and the Measures and
  Progress pages are looked at by hand in both themes.
- No session screen is touched, so `/ipad-check` isn't due.

## Decisions

**Q1 (2026-12-27): on "Bike distances" the subtitle has a line of its own, under the row, over the whole width (B).** The spec had it under
the title, in the left column (A). Measured in WebKit with the
real page, a mocked API and a mock-up of the total, on the iPad of the end-to-end tests in landscape: the header is 614 px wide, the switch with the
select takes 326 and the total 144, so the title gets 120.

| Header's height          | Today | A: in the left column (spec) | B: a line of its own under the row |
| ------------------------ | ----- | ---------------------------- | ---------------------------------- |
| iPad landscape, en / pl  | 60    | 120 / 138                    | 70 / 70                            |
| iPad portrait, en / pl   | 98    | 96 / 108                     | 118 / 118                          |
| Phone, en / pl           | 149   | 159 / 201                    | 169 / 169                          |

- **B, chosen**: title, total and switch in one row, the subtitle under them; where the switch doesn't fit in the row, the subtitle stands
  between the first row and the switch. It is the same height in both languages, and the card hardly gets higher in landscape. It costs 10 to 20 px
  in portrait. The spec's Behaviour and its Q2 are corrected; AC-11 and AC-19 hold as written.
- **A, rejected**: in landscape the subtitle becomes a column of four or five short lines, and the header is twice as high.

## Small choices

Not in the spec; approved by the owner with the plan (2026-12-27):

- The label and the number are aligned to the right, so the unit stays in place when the number gets longer, and on a phone they end at
  the card's edge.
- When loading another period fails, the total goes away with the old bars, as the card then shows only the message.
