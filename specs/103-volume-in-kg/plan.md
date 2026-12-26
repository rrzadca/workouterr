---
spec: spec.md
status: approved
---

# Plan: 103. Volume in kg on the volume chart

## Approach

The API adds one list of numbers per point; the browser draws another of the values it already gets, and writes the texts.

- **The rule keeps the order, the endpoint makes it.** `VolumeChartRules` gives the heaviest weight's reps in the order of the
  sets it is given, and `topWeightSets` becomes the length of that list, so the two can't disagree (AC-4). The days still
  come in any order, but two sessions of one date must now come in the order done, which the rule's comment and the case
  file say. Rejected: a start time in the rule's input, which it would use for nothing else.
- **The API sends numbers, not a text.** "60 kg × 10, 8, 6 reps" needs the language on screen, which the browser knows. It also
  decides there whether the reps are equal.
- **The volume gets a scale of its own**, `volumeScale` (kg from 0), beside the four in `chart-format.ts`. `changeScale` stays as it
  is for the Measures page (AC-15).
- **The second line is an optional part of the shared card.** A page may give a point a `detail`; `ChartCard` puts it under the
  row, after the point's own date, and in a table column of its own. Without one the box and the table are built as today, so the
  other five cards don't change. Rejected: a box of the volume card's own, which would repeat the marking, the hovering
  and the dates.

## Changes

**Domain** (`domain-rule` skill)

- `contracts/domain-cases/volume-chart.json`: `topWeightReps` in every expected point; three new cases (AC-1 to AC-3); the file's
  description says what the field is and in which order the sessions of a date come.
- `VolumeChartRules.cs`: `VolumePoint.TopWeightReps` (`IReadOnlyList<int>`); `HeaviestOf` answers the weight and its reps.

**API** (`api-change` skill)

- `VolumeChartEndpoint.cs`: `VolumePointResponse.TopWeightReps`, last and optional (`IReadOnlyList<int>? = null`), as `TopWeight` was
  added at task 76. The query sorts each exercise's sets by `Position` in SQL and also reads the session's ID and the
  exercise's `Position`; the rows are then sorted in C# by the session's start, its ID and that position. `ToLookup` and
  `GroupBy` keep the order they are given, so it reaches the rule.
- `contracts/openapi/workouterr.json` and `web/projects/api-client`: regenerated. The zod schema gets
  `topWeightReps: zod.array(zod.int()).nullish()`.

**Web** (under `web/projects/workouterr/`)

- `charts/chart-format.ts`: `VolumePoint`, `volumeAxis`, `volumeScale` and `formatVolume`. The axis is worked out as the distance
  one, so both use one function for "from 0 to the first whole step above the highest". `formatVolume` rounds to whole kg, halves up,
  at least 1; the axis has a formatter without that minimum, as its first label is "0 kg".
- `charts/chart-line.ts`: the comment that lists the scales.
- `charts/chart-card/`: `PointTexts.detail` (optional), and in `ChartTexts` `detailColumn` and `valueColumn` (optional, else "Value"). The
  box's row becomes the marker beside a column of two lines: the name, the value and the change, then "Dec 5 · 60 kg × 6 reps × 3
  sets", on one line and cut with "…". The date moves there only when there is a detail. The table gets the detail's column,
  between the date and the value, only when the page names it.
- `progress/volume-card/`: `volumeScale`; `describePoint` gives the volume as the value and what was lifted as the detail; the
  two headings.
- `public/i18n/en.json`, `pl.json`, under `progress.volume`: the subtitle; `lifted` and `volume` for the headings ("Lifted",
  "Volume"; "Wykonano", "Objętość"); `weightReps` ("60 kg × 8 reps", by number); `weightDifferentReps` ("60 kg × 10, 8, 6 reps");
  `weightSets` stays, and takes either "60 kg" or "60 kg × 8 reps" before its "× 3 sets".

**End-to-end**: `progress.spec.ts` and `demo.spec.ts` look for the volume, the change and what was lifted. The test with six long
names gives one exercise ten sets of different reps, the longest text of a row.

**Docs**: `project-scope.md` (the spec's Scope changes); `charts/CLAUDE.md` (the fifth scale, `changeScale` for Measures alone, the
detail); `web/CLAUDE.md` ("A volume point is written as its heaviest weight × sets, not its volume"); `api/CLAUDE.md` (the rule's
answer, the order of the sets, the optional field).

No migration, no configuration and nothing on the server.

## Tests

| Criterion    | Test                                                                                                      | Where                                          |
| ------------ | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| AC-1         | new case: three equal sets                                                                                | `volume-chart.json`, `VolumeChartTests`        |
| AC-2         | new case: the worked example                                                                              | `volume-chart.json`, `VolumeChartTests`        |
| AC-3         | new case: two sessions of one date; new: the later session saved first                                    | the same; `VolumeChartEndpointTests`           |
| AC-4         | the 20 cases there are, with the new field                                                                | `volume-chart.json`                            |
| AC-5         | new: different reps in one session, the exercise twice                                                    | `VolumeChartEndpointTests`                     |
| AC-6         | new: the field is in the document and not required; the document's diff                                   | `OpenApiDocumentTests`                         |
| AC-7         | new: `volumeAxis` and its labels in both languages; the card gives the drawing `volumeScale`              | `chart-format.spec.ts`, `volume-card.spec.ts`  |
| AC-8, AC-9   | the tapped date's rows: equal reps, 1 rep, 1 set, different reps, in both languages                       | `volume-card.spec.ts`                          |
| AC-10        | the same rows: the date before what was lifted, or none                                                   | `volume-card.spec.ts`, `chart-card.spec.ts`    |
| AC-11        | new: `formatVolume` of 787.5, 0.25 and thousands; 787.5 in the box and the table                          | `chart-format.spec.ts`, `volume-card.spec.ts`  |
| AC-12        | "gives screen readers a table of every point…", with the five headings                                    | `volume-card.spec.ts`                          |
| AC-13        | "has a dash for a point without its weight" becomes two: without the reps, and without the weight too     | `volume-card.spec.ts`                          |
| AC-14        | new: the subtitle in both languages                                                                       | `volume-card.spec.ts`                          |
| AC-15        | the specs of the other cards and of `changeAxis`, unchanged (guards)                                      | `measures/`, `progress/`, `charts/`            |
| AC-16        | the two volume tests, the one with six long names, the picked year, the demo                              | `e2e/progress.spec.ts`, `e2e/demo.spec.ts`     |

**The domain and API tests must compare the reps in order.** A C# record compares a list by reference, so `Assert.Equal` on two
`VolumePoint`s would now fail even when they are the same. `Assert.Equivalent` would pass, but it ignores the order of a list, which is
what AC-2, AC-3 and AC-5 are about. Each of the two test classes gets a small comparer: the records with the same list, then the
lists by `SequenceEqual`. The production records keep their plain equality.

## Order of work

1. **Domain.** The field on `VolumePoint`, always empty, and the comparer, so the cases fail for the missing reps and not because the
   file can't be read; the cases; the rule. `dotnet test --project tests/Workouterr.Domain.Tests`.
2. **API.** The endpoint's tests, the field and the order; the contract and the client regenerated. `dotnet test`, and the web's
   lint, build and tests, as nothing uses the field yet.
3. **The shared charts.** `volumeScale` and its texts; the detail in `ChartCard`, tested with the card's own spec. No page looks different.
4. **The volume card** with its texts in both languages.
5. **End-to-end**, `npm run e2e`.
6. **The scope and the notes**, then every check of both sides once more, with `check-openapi.sh` and `check-api-client.sh`.

## Deploy and risks

- **Old and new at once.** An open tab's zod schema drops a field it doesn't know, and the percentages it draws are still sent. A new
  page with the old API gets no reps and falls back (AC-13). So the order of the containers doesn't matter, and a rollback needs
  nothing.
- **The box's height on a phone.** Every row now has two lines. By the font sizes, six rows, the heading and the edges need about 274
  of the drawing's 288 pixels. Only the end-to-end test proves it; if it doesn't fit, the volume chart alone gets a higher
  drawing (the spec's Q6).
- **The box's width on a phone.** "374,5 kg × 33 powt. × 10 serii" after a date is close to the whole width, and with a year in the date
  it can be cut. The table has it whole.
- **Labels of the axis** are longer ("12,000 kg" for "+50%") and take some of the drawing's width on a phone.
- **By hand at the build**: the look of the box and the axis in both themes, and how flat a light exercise is beside a heavy one.

## Small choices

Not in the spec; approved by the owner with the plan (2026-12-26):

- Polish writes the reps as "powt." for every number, as the session screen does: "60 kg × 8 powt. × 3 serie".
- A list of different reps always ends in "reps", also after a 1: "60 kg × 5, 3, 1 reps".
- In the table, "Lifted" has a dash when an older API sends no weight, as today, since a cell can't be left out.
