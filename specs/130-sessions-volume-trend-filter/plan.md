---
spec: spec.md
status: approved
---

# Plan: 130. Trend and training filter on the sessions volume chart

## Approach

- **The trend is worked out in the API, the filter in the browser.** The fit needs exact decimals and a tested rule, and `TrendRules.Fit` (task 93) is there already. The filter only
  hides lines the browser has, so a pick needs no request.
- **A trend belongs to its line in the answer**: `trend` on each `PlanLineResponse`, not a list beside the lines. A plan and its trend then can't come apart, and the filter takes both at once.
- **The shared chart takes one trend or several in the same input.** `trend` becomes `ChartTrend | readonly ChartTrend[] | null`, and one pure function, `trendsOf`, makes a list of it where it is read.
  Rejected: a second input `trends`, as two inputs for one thing could disagree; and replacing `trend` by a list, which would change three cards and their tests for nothing (AC-16).
- **The select is the shared card's, through an input**, like the select of years. `ChartCard` owns the marked date, so only it can close the box on a pick. Rejected: projecting the select from the
  page, which would then need a way to tell the card to close its box.
- **The looks are given before the filter.** `namedLines` runs over every plan of the answer, then the picked one is taken out of its result, so it keeps its colour and marker.

### Checked before writing this (2027-01-01)

- `TrendRules.Fit` needs no change, and `weightLiftedAxis` already takes the heights of trends, so the axis has room for several.
- An end below 0 is already cut by the axis with its slope kept (`lines-chart.spec.ts`, task 93, AC-14).
- radinf-ui's select cuts a long value with an ellipsis, and its list is as wide as the select, so a long name wraps in the list.
- `trendsOf` as `[trend ?? []].flat()` compiles under `strict` and gives the right list for null, one, several and none.
- These tests and helpers of today expect one select, or no trend, and have to change:
  - `yearSelect` (`charts.testing.ts`) takes the card's first select, which would become the plans';
  - `expectHeaderInsideCard` (`e2e/charts.ts`) expects one select in the header;
  - `progress.spec.ts` (unit) counts one select on this card;
  - `demo.spec.ts` expects the plan alone in the legend, which gets "Trend" after it.

## Changes

### Domain (through the `domain-rule` skill)

- `contracts/domain-cases/sessions-volume-trend.json`, new, C# only. The input is that of `sessions-volume-chart.json`; the expected value is a list of `{ planId, trend }`, with null for a plan without one.
  The existing file doesn't change.
- `Charts/SessionsVolumeChartRules.cs`: `Trend(points)`, null with fewer than three, like `FtpRules.Trend`: positions are `DayNumber`, both ends rounded to whole kg, halves away from zero. New records
  `SessionsVolumeTrend(From, To)` and `SessionsVolumeTrendEnd(Date, WeightLifted)`.

### API (through the `api-change` skill)

- `SessionsVolumeChartEndpoint.cs`: `PlanLineResponse` gets a last property, `SessionsVolumeTrendResponse? Trend = null`, so it is optional in the document:

  ```json
  { "planId": "…", "name": "Winter", "isArchived": false, "points": [ … ],
    "trend": { "from": { "date": "2026-10-05", "weightLifted": 4310 }, "to": { "date": "2026-12-14", "weightLifted": 4870 } } }
  ```

- No new query, parameter, migration or configuration: the trend comes from the points already worked out. The document and the client are regenerated.

### Web, shared chart (`features/charts/`)

- `chart-line.ts`: `ChartTrend` gets an optional `id`, which tells several apart; `chart-format.ts`: `trendsOf`.
- `LinesChart`: a series for each trend, after all the lines; the axis gets the ends of them all. The series' ID has the trend's `id`, so ECharts doesn't turn one plan's trend into another's when the filter changes.
- `ChartCard`: a legend item and a sentence for each trend, in their order.
- `ChartCard`, the select: an input `filter` (`ChartFilter`: its label, its options and the picked value; null by default, for no select) and an output `filterPicked`. It stands first in the wrapper of the
  periods and the years, `size="sm"`, 13 rem wide (`w-52`). A pick closes the box.
- The two selects get a `data-testid` each (`chart-filter`, `chart-years`). `yearSelect` finds the years by it, and a new `filterSelect` and `pickFilter` stand beside it in `charts.testing.ts`.

### Web, the card (`progress/sessions-volume-card/`)

- `pickedPlan`, a signal with the plan's ID, name and archived flag, or null. The name is kept because an answer without the plan doesn't have it; while the answer has the plan, its name there is used.
- The options: "All plans", then `namedLines` over the answer's plans, with the picked one added when it is missing. They are worked out apart from the lines, so an added plan moves no colour.
- `lines`, `chart` and `trend` are of the picked plan alone, or of all. With nothing of it, `chart` is empty, and `ChartCard` already says "Nothing in this period." or "Nothing in 2026.".
- The trends: `trendLook` of the line's look, the real heights, and the texts from `Math.max(0, …)`. Named with the plan when more than one line is shown.
- Translations:

  | Key                                 | English                                       | Polish                                      |
  | ----------------------------------- | --------------------------------------------- | ------------------------------------------- |
  | `charts.trendOf`                    | Trend: {{line}}                               | Trend: {{line}}                             |
  | `charts.trendOfSentence`            | Trend: {{line}}, from {{from}} to {{to}}.     | Trend: {{line}}, od {{from}} do {{to}}.     |
  | `progress.sessionsVolume.plan`      | Training plan                                 | Plan treningowy                             |
  | `progress.sessionsVolume.allPlans`  | All plans                                     | Wszystkie plany                             |

  One plan alone keeps `charts.trend` and `charts.trendSentence`.

### End-to-end

- `charts.ts`: `expectHeaderInsideCard` takes every select of the header. `pickYear` already finds its select by name, so it picks a plan too; it is renamed `pickOption`.
- `progress.spec.ts`: a new test for AC-17; the long names' test (task 129) grows into AC-18. `demo.spec.ts`: the trend and the select.

### Docs

- `project-scope.md`: the spec's Scope changes, and the demo's paragraph, which lists the charts with a trend. `docs/design/README.md`: the charts' entry.
- `api/CLAUDE.md` (the rule, the optional field), `web/CLAUDE.md` (the card's filter), `features/charts/CLAUDE.md` (several trends, the `filter` input).

## Tests

Each is written first and seen failing. "Cases" are in `sessions-volume-trend.json`, run by `SessionsVolumeTrendTests`.

| Criterion  | Test                                                                                                                                     | Where                                    |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| AC-1       | cases: 600, 650.5 and 640.25 kg on days 0, 7 and 21 give 616 and 648 (by order alone: 610 and 650); 100.5, 101.5 and 102.5 give 101 and 103 | cases                                    |
| AC-2       | cases: one point, two points, and three sessions on two dates                                                                            | cases                                    |
| AC-3       | cases: two plans, three points and two, their dates mixed                                                                                | cases                                    |
| AC-4       | cases: 900, 100 and 50 kg, a week apart, give 775 and −75                                                                                | cases                                    |
| AC-5       | sessions in and out of the period, and in two years: each answer's trend is of its own points; null with two                             | `SessionsVolumeChartEndpointTests`       |
| AC-6       | the class's existing tests, unchanged                                                                                                    | the same                                 |
| AC-7       | the document's diff read: two new schemas and one property, not `required`                                                               | `check-openapi.sh`, `check-api-client.sh` |
| AC-8       | the legend, the look, the sentence in both languages; no trend with a null                                                               | `sessions-volume-card.spec.ts`           |
| AC-9       | two plans: names, order and sentences; one of two with a trend is still named with its plan                                              | the same; `chart-card.spec.ts`, `lines-chart.spec.ts` for two trends |
| AC-10      | the height given to the drawing is −75, the sentence says 0 kg                                                                           | `sessions-volume-card.spec.ts`; the cut itself: `lines-chart.spec.ts`, as it is |
| AC-11      | the options in both languages, an archived plan, "All plans" picked; one plan alone                                                      | `sessions-volume-card.spec.ts`           |
| AC-12      | the second plan picked: its look, legend, box, table and trend; no request; back to all                                                  | the same; the box closing: `chart-card.spec.ts` |
| AC-13      | a pick, then 1 year, then a year                                                                                                         | `sessions-volume-card.spec.ts`           |
| AC-14      | a pick, then a period and a year without it, where another plan has sessions: both messages, the select's text and options               | the same                                 |
| AC-15      | an answer without `trend`                                                                                                                | the same                                 |
| AC-16      | the specs of the other cards, and the existing tests of `ChartCard` and `LinesChart`, unchanged                                         | `features/charts`, `measures`, `progress`; `measures.spec.ts` (e2e) |
| AC-17      | two plans with three sessions each: pick one, its box and sentence, one dashed line; back to all, two                                    | `e2e/progress.spec.ts`                   |
| AC-18      | two plans of 100 characters, in Polish, each picked: iPad both ways up, and a phone                                                      | `e2e/progress.spec.ts`                   |
| AC-19      | the demo's line has a trend; the legend, the dashed line and the select's options in both languages                                      | `DemoAccountTests`, `e2e/demo.spec.ts`   |

## Order of work

1. **Domain**: the cases and a rule that answers null, so they fail; then the rule. `dotnet test --project tests/Workouterr.Domain.Tests`.
2. **API and contract**: the endpoint's tests, the field, `dotnet test`; the document's diff; the client. The web's checks pass, as nothing reads the field yet.
3. **Several trends** in `trendsOf`, `LinesChart` and `ChartCard`, with the existing specs unchanged.
4. **The `filter` input** of `ChartCard`, with `yearSelect` and the two `data-testid`s. No page uses it yet.
5. **The card's trends**, with their translations.
6. **The card's filter**, and the count of selects in `progress.spec.ts` (unit).
7. **End-to-end**: the helpers, the new and changed tests, then the whole `npm run e2e`.
8. **The scope and the notes**, then every check of both sides again, with `check-openapi.sh` and `check-api-client.sh`.

## Deploy and risks

- **Old and new at once.** An open tab's schema drops the field it doesn't know. A new page that reaches the old API gets lines without trends, and its select works. A rollback needs nothing, as nothing is stored.
- **The header gets wider.** The three controls need about 550 px beside a title of at least 240, and an iPad in landscape has about 615, so there they move under the title, one line more. On a phone the select
  of plans stands on a line above the periods. By arithmetic, not yet seen; AC-18 checks that nothing leaves the card.
- **The shared card and drawing are edited**, which every chart uses. Their existing tests stay as they are, which is the safeguard.
- **Many plans at once** give as many dashed lines over the others. Accepted in the spec (Q5); the filter is the way out.
- No session screen is touched, so `/ipad-check` isn't due.

## Small choices

Not in the spec; approved by the owner with the plan (2027-01-01):

- The sentence with a plan's name: "Trend: Winter, from 4,310 kg to 4,870 kg.".
- "More than one plan shown" counts the lines, not the trends: of two plans with only one trend, it is still "Trend: Winter".
- An archived plan is named as in the legend there too: "Trend: Winter (archived)".
- The select is 13 rem wide. A longer name is cut in it and whole in its list.
- A picked plan that the days shown don't have is listed in its place by name, like the others.

## Open questions

None.
