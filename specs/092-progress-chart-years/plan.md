---
spec: spec.md
status: approved
---

# Plan: 92. Pick a year on the Progress charts

## Approach

One new small rule and endpoint for the list of years, a `year` beside the `period` on the four endpoints, and a select in the
shared `ChartCard`, shown only on the cards that give it years.

- **The rules get the edges of what is shown, not a year.** A year is January 1 to December 31, and a period its first day to
  today, so each rule needs only a first and a last day. What a year or a period means is worked out in one place in the API.
- **The distance rule needs today as well as the last day.** The legend names every sport done up to today, while the points
  end with the year. Now one parameter says both, which would hide the card for a year before the first ride.
- **The volume rule does the cutting itself.** Today the endpoint drops the days before the period, so no domain case could
  prove where the change in % starts. The endpoint keeps only the rough cut in SQL.
- **The fitness rule doesn't change.** Asked for December 31 as its last day, it already gives a past year. Its parameter
  `today` becomes `to`, as it no longer is today.
- **`year` is read as text**, like the period. Bound as an `int`, a wrong one would be a 400 without the field's name (AC-10).
- **The page asks for the years once** and gives them to the four cards. Each card keeps its own choice.

## Changes

**Domain** (`domain-rule` skill)

- `chart-years.json`, new: the date of the first activity (or null) and today → the years. `ChartYears.Of(first, today)`, in
  `Charts/`.
- `distance-chart.json`: an optional `to`, the last day shown; left out, it is `today`, so the existing cases stay as they are.
  `DistanceChartRules.Chart(step, from, to, today, distances)`: names the sports up to `today`, gives points up to `to`, and
  none when the first distance is after `to`.
- `volume-chart.json`: optional `from` and `to`. `VolumeChartRules.Points(from, to, days)`: drops the days outside, then
  measures the change from the first one left.
- `fitness.json`: `today` is renamed `to`, here and in `FitnessRules.Points(from, to, loads)`; new cases for years.

**API** (`api-change` skill)

- `Infrastructure/Charts/ChartRange.cs`, new: reads `period` and `year` into one value, or into the 400's errors.
  - Exactly one of the two. Neither is an error of `period`, both an error of `year`.
  - A year is digits only, from 1 to the year of the device's date, held to `LatestDate.OnEarth`.
  - It answers what the endpoints ask: the day it reaches back to, the first day on a chart of days (the Monday for a period,
    January 1 for a year), and the last day (none for a period, December 31 for a year).
- `ChartPeriod.cs`: `DescribeYear`, which documents the parameter as a whole number from 1. The Measures and FTP endpoints
  keep their required `period`.
- The four endpoints: `period` and `year` are both optional. Distances and fitness end at the earlier of the range's last day
  and today. A year's distances have the step `MONTH`, which open tabs know.
- The volume's query also gets an upper edge, a day wider than the year (`SessionDates.LatestStart`, beside `EarliestStart`);
  the rule then cuts by the local date.
- `ProgressYearsEndpoint.cs`, new: `GET /api/progress/years?today=` (`GetProgressYears`) answers `{ years: [2024, 2025, 2026] }`.
  - Activities: the smallest `LocalStartedAt`, in SQL.
  - Finished sessions: two columns of each, and the smallest local date worked out in .NET. The first by UTC isn't always the
    first by its own clock.
- The document: a new address and answer, a new optional parameter, `period` no longer required. No answer changes.

**Web, shared chart** (`features/charts/chart-card/`)

- New inputs `years` (none by default, so the Measures cards need no change) and `year` (null for none), and an output
  `yearPicked`.
- The select is a `rad-form-input-select`, `size="lg"`, after the switch in the header, which already wraps. Its first option has
  the value null, which the component treats as clearing the choice. It is shown with the switch, when there are years.
- With a year picked the switch gets null, which checks neither radio. Both picks close the box.

**Web, page** (`features/progress/`)

- `chart-choice.ts`, new, used by the three card components: the period, the year, what picking each does, and the request's
  parameters. Picking a year leaves the period as it was, so "Year" goes back to it.
- `progress.ts`: requests the years and passes them on. They stay while a new day's list loads; a failed first request means none.
- `VolumeCard`, `DistanceCard`, `FitnessCard`: the choice in place of the period's signal. The last answer is kept **with the
  year it was for**, for two reasons:
  - "Nothing in 2024." must name the year on screen, not the one still loading.
  - `FitnessCard` disappears only for an answer to a period. Otherwise going back from an empty year would remove the card
    until the period's answer comes.
- `FitnessCard`: the table has the Sundays and the last day of the answer, instead of today.
- `en.json`, `pl.json`: `charts.year` ("Year", "Rok"), `charts.noneInYear` ("Nothing in {{year}}.", "Brak wpisów w {{year}} roku."),
  and the new caption of the fitness table.

**End-to-end**: a new test per language and theme in `progress.spec.ts`, with a `pickYear` step in `charts.ts`; the years of a demo in
`demo.spec.ts`.

**Docs**: the spec's Scope changes in `project-scope.md`; the notes in `api/CLAUDE.md`, `web/CLAUDE.md` and
`features/charts/CLAUDE.md`; `docs/design/README.md`.

Not touched: the database, server configuration, the demo's data, the legal texts, the Measures page.

## Tests

The API's are under `api/tests/`, the web's under `web/projects/workouterr/src/app/features/`.

| Criterion | Test                                                                                          | Where |
| --------- | --------------------------------------------------------------------------------------------- | ----- |
| AC-1      | 2024 to 2026; this year only; no first date; a first date next year                           | `chart-years.json`, run by a new `ChartYearsTests` |
| AC-2      | The worked example's rides, a case per year                                                   | `distance-chart.json`, `DistanceChartTests` |
| AC-3      | A sport only before and one only after the year; a year before any distance                   | `distance-chart.json` |
| AC-4      | The worked example's volumes in 2025; a day on each edge of the year and one outside each     | `volume-chart.json`, `VolumeChartTests` |
| AC-5      | The load of December 31, seen in 2025 (ends December 31) and in 2026 (ends today)             | `fitness.json`, `FitnessTests` |
| AC-6      | A year after the last load: 365 days; a year before the first: none                           | `fitness.json` and `FitnessTests` (the count, rather than 365 rows by hand) |
| AC-7      | Sessions only, activities only, both ways round, one in progress, an activity without sport and distance, neither | `ProgressYearsEndpointTests` (new) |
| AC-8      | 23:30 on December 31 in New York and 00:30 on January 1 in Warsaw: the list and each chart; two sessions whose order by UTC and by local date differ | `ProgressYearsEndpointTests`, `VolumeChartEndpointTests`, `DistanceChartEndpointTests`, `FitnessChartEndpointTests` |
| AC-9      | Three years of history, the middle one asked for                                              | the three chart test classes |
| AC-10, 11 | `abc`, `2024.5`, `+2024`, empty, `0`, `-1`, next year: 400 with `year` among the errors; year 1: 200 without points; both; neither | a theory in each of the three |
| AC-12     | The existing tests with unchanged expectations; the document's diff read by hand              | the same classes, `check-openapi.sh`, `check-api-client.sh` |
| AC-13     | Two users, logged out                                                                         | `ProgressYearsEndpointTests`, the three chart classes |
| AC-14     | `today=9999-12-31`                                                                            | `ProgressYearsEndpointTests` |
| AC-15     | The options on four cards, "Year" chosen, 1 year checked, none on the fifth; no select without `years` | `progress.spec.ts`, `chart-card.spec.ts` |
| AC-16, 17 | The one request, neither radio checked, the box closed; back by a period, by the same period as before, and by "Year" | `progress.spec.ts`, `chart-card.spec.ts`, `chart-choice.spec.ts` (new) |
| AC-18     | An empty year on each card; the old year's name while the next loads; the fitness card stays while a period loads after it | the three cards' specs |
| AC-19     | An empty list, a 500, and a list that stays while a new day's loads                           | `progress.spec.ts` |
| AC-20     | A year ending on a Thursday, and one ending on a Sunday (once)                                | `fitness-card.spec.ts` |
| AC-21     | Every year in the select, the box's values, the empty year, back to a period; the box inside the card and no sideways scroll | `e2e/progress.spec.ts` |
| AC-22     | Two or three years, and walks in the previous one                                             | `e2e/demo.spec.ts` |
| AC-23     | By the owner on the iPad, after the deploy                                                    | by hand |

The fitness cases of AC-5 and AC-6 pass as soon as they are written, as the rule already does it. What fails first there is the API test.

## Order of work

Each step starts with its failing tests and ends with the checks of the side it touches green.

1. **The rules**: `chart-years.json` and its rule; then the edges of the distance, volume and fitness rules, with the endpoints
   passing what they do today, so every existing API test still passes.
2. **The list of years**: its tests and the endpoint.
3. **`year` on the four endpoints**: `ChartRange`, the tests, then the contract and the client.
4. **The shared card**: the select and its texts. Nothing on screen changes yet.
5. **The cards**: `ChartChoice`, the answer kept with its year, the empty year, the fitness table.
6. **The page**: the request for the years. Every test of `progress.spec.ts` now also answers it. The select appears here.
7. **Whole flow**: the end-to-end tests.
8. **Docs**, then every check of both sides once more and `npm run e2e` in full.

## Deploy and risks

- **No migration and no configuration.** Older tabs keep sending `period` and get the same answers.
- **During the deploy**, a new page that reaches the old API gets a 404 for the years, so it has no select and never sends a
  `year`. After a rollback, a tab with the select already open gets a 400 for a year, on that card alone, until a reload.
- **The likeliest mistake is the edge of a year**: UTC and local dates differ around New Year's Eve. Hence AC-8 on every chart.
- **Phone width**: the header wraps, so the switch and the select may take a row each in Polish. Only the end-to-end test and a look at it
  will show; not tried beforehand.
- **One more request on opening the page**, over two columns of the sessions. The fitness card already reads more.
- **iPad checklist**: not due, as the session screen doesn't change. AC-23 is a check of its own.

## Decisions

Found while planning (2026-12-25):

- On the volume chart the current year ends on December 31, not today. It differs only for a session dated tomorrow by its own
  time zone (trained in Tokyo, looked at in New York), which the periods show too; ending today would hide it from the year
  alone. The spec's "ends today" names the distance and fitness charts, which cut in the same way as in a period.
- A user with no exercise chosen has no select on the volume card, as the card has no switch then either.

## Open questions

None.
