---
spec: spec.md
status: done
---

# Plan: 74. Volume chart of the chosen exercises

## Approach

- **The same three layers as Measures.** The domain works out the points from exact decimals, the API picks the exercises
  and the period, the browser draws. The browser never computes a volume or a percentage.
- **An endpoint of its own**, `GET /api/progress/volumes`, which answers every line at once. Rejected: one call per
  exercise to the endpoint that exists. It has no periods or changes, and six requests could fail one by one.
- **A new domain rule, not a new mode of `ChartRules`.** That one gives a point per session, this one a point per date.
  They must agree on what a volume is, so the sum moves to one function both call. The change in % moves out of
  `BodyChartRules` the same way.
- **The option is a plain `bool?` in the request**, with null and "left out" both meaning "keep". The Strava type needs its
  `init` property and `Has…` flag only because null means something there (unlink). Here it doesn't, so a constructor
  parameter with a default is enough.
- **The number 6 is sent with the refusal.** The 400 carries it as an extra member beside `errors`, which Problem Details
  allows, and the form puts it in its message. Rejected: 6 in the two translation files, a second copy of an API limit;
  `maxItems` on the chart's answer, as an open tab would refuse the whole chart if the limit were ever raised.
- **Move the drawing first, then use it.** `ChangesChart` and what it needs go to a new folder, `features/charts/`, with no
  page of its own, like `features/activities/`. That step changes nothing on screen, so the Measures tests prove it.
- **The drawing takes the points and the looks apart**: `chart`, a record of points by line name, and `lines`, each
  line's name, label, colour, marker and width, in order. `BodyChartResponse` already is such a record, so the Measures
  specs keep their data and their expectations as they are (AC-27). Rejected: one list of lines holding their points,
  tidier, but it rewrites those expectations.
- **One card for both pages.** The switch, box, table, legend and messages are about 140 lines of template that would
  otherwise be there twice. Measures' `ChangesCard` keeps its inputs and only passes its texts on.

### Checked before writing this

| Question                                            | Answer                                                                                       |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Six rows with long Polish names, 311 px wide        | wrapped names: 368 px high, far over the drawing's 256; one line each: 254.5 px              |
| Room for a name there, with `12345,5 kg +173,6%`    | 118 px, so five of the six names tried are cut (Q1); at 700 px none is                    |
| Can a spec reach a `@defer` block one component down | yes, Angular's `getDeferBlocks` goes into child components (read in its source)               |

The box was a throwaway page in WebKit with the app's fonts and sizes, outside the repository.

## Changes

**Domain** (through the `domain-rule` skill)

- `contracts/domain-cases/volume-chart.json`: input, a list of days with their sets (`date`, `sets`: `logged`, `weight`,
  `reps`), in any order and with a date there more than once; expected `date`, `volume`, `changePercent`.
- `Charts/VolumeChartRules.cs`: `Points(days)`. Groups by date, sums, drops the volumes of 0, sorts, works out the change.
- `Charts/Volume.cs` (Σ weight × reps of the logged sets) and `Charts/Change.cs` (the percentage, one decimal, halves away
  from zero), used by the new rule, `ChartRules` and `BodyChartRules`. Their own cases stay as they are.

**Database**

- `Exercise.ShowInProgress`, a `boolean` that can't be null, default `false`: migration `AddExerciseShowInProgress`.
  Existing rows get `false`. The default stays in the database, so the previous image can still insert exercises.

**API** (through the `api-change` skill)

- `ExerciseRequest.ShowInProgress` and `ExerciseResponse.ShowInProgress`, both optional.
  - `Validate`: on with metrics other than WEIGHT + REPS is a 400 naming the field (AC-9).
  - `ApplyTo`: on only for WEIGHT + REPS, else off; left out, it keeps the stored value (AC-8).
  - `Exercise.MaxShownInProgress = 6`. Create and update count the user's **other** exercises with it on, archived ones
    too, and only when this request turns it on, so saving one of the 6 again works. Two saves at the same moment could
    end one over, as with the 500 exercises; the page then still draws, with the first look used twice.
- `GET /api/progress/volumes?today=2026-12-23&period=THREE_MONTHS` (`GetVolumeChart`), in its own
  `Features/Progress/VolumeChartEndpoint.cs`. Answers `lines`, in no order: `exerciseId`, `name`, `isArchived`, `points`
  (`date`, `volume`, `changePercent`).
  - Two queries: the chosen exercises, then the logged sets of those in finished sessions. None chosen: only the first.
  - The date is the session's local one. As in `ListSessions`, the query narrows by UTC, a day wider than the period, and
    .NET works out the local dates. "All" doesn't narrow, as no date is before the first one.
- `Infrastructure/Charts/ChartPeriod.cs`: the period and its first Monday, moved from `Features/Body` so both endpoints
  share them. The document keeps `BodyChartPeriod` and gets `ChartPeriod` beside it, so it is only added to (AC-11).
- **Export**: nothing to write, it uses `ExerciseResponse`.
- **Demo**: `demo-template.json` gets `progressExercises`, four English names. The builder finds the user's copies and
  fails on an unknown name; `DemoAccountService` turns the option on.

**Web**

- `features/charts/` (new):
  - `changes-chart/`, `line-marker/` and `changes-format.ts`, moved from `measures/` with their specs. The component keeps
    its name, so the end-to-end tests still find it and its file.
  - `line-looks.ts`: the six looks (token, class, marker): the five of Measures and the star.
  - `chart-card/`: the card, taken out of `ChangesCard`. A page gives it the points, the lines, its texts, a function that
    writes a point's value and date, and what to show when there is nothing to chart (projected, as Progress has a link).
    In the box each name keeps to one line and is cut with "…" when it doesn't fit.
- `features/measures/`: `ChangesCard` becomes a thin wrapper; `chart-lines.ts` takes its looks from `line-looks.ts`.
- `features/progress/`: `Progress` becomes the frame around two cards, each with its own requests, so neither waits for
  or fails with the other.
  - `volume-card/`: sorts the lines by name in the language on screen, gives each a look by its position, keeps the old
    lines while another period loads. Its drawing is 288 px high, not 256, so six rows have room to spare.
  - `records-card/`: the "Personal records" card as it is, with the two exercise lists it takes names from.
  - Removed: `progress-chart/`, `progress-format.ts`, the rep-max part of `records-format.ts`, their specs and texts.
- `features/exercises/`: the editor's switch with its line of text, and the message for a refused seventh.
- `tokens.css`: the sixth colour, `--chart-star`, `#944dd3` and `#b974fd`; the other five renamed after their markers too. `en.json`, `pl.json`: the new texts; the chart's shared ones move
  from `measures.changes` to `charts`, word for word.

**End-to-end**: new `progress.spec.ts`; `saveFinishedSession` in `fixtures.ts` takes optional exercises with their sets.

**Docs**: the spec's scope changes; the notes the spec lists; a `CLAUDE.md` for `features/charts/`; the "optional field an
update must keep" rule in `api/CLAUDE.md` and the `api-change` skill gets the simpler `bool?` form. Nothing on the server.

## Tests

Each is written first and seen failing.

| Criterion    | Test                                                                                                       | Where                                                 |
| ------------ | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| AC-1 to 6    | one case or more each; the worked example is one                                                           | `volume-chart.json`, `VolumeChartTests`               |
| AC-7         | create and update with it on, then off; the list, archive and restore answers too                          | `ExerciseEndpointTests`                               |
| AC-8         | a body without the field keeps it; the same body with other metrics turns it off                           | `ExerciseEndpointTests`                               |
| AC-9         | each other kind of metrics: 400 naming the field                                                           | `ExerciseEndpointTests`                               |
| AC-10        | the seventh by create and by update, one of the 6 archived; one of the 6 saved again; two users; the 6 sent | `ExerciseEndpointTests`                               |
| AC-11        | a row inserted with SQL that doesn't name the column reads as off; the document's diff read                | `ExerciseStorageTests`, `scripts/check-openapi.sh`    |
| AC-12        | the option on one exercise, off on another                                                                 | `ExportEndpointTests`                                 |
| AC-13, 14    | with and without the option, no points, archived; in progress, another routine, a swap, an extra           | `VolumeChartEndpointTests`                            |
| AC-15        | the first Monday and the Sunday before, at 23:30 and 00:30 in zones far from UTC; "All"                    | `VolumeChartEndpointTests`                            |
| AC-16        | a set edited, then the session deleted                                                                     | `VolumeChartEndpointTests`                            |
| AC-17        | an unknown period, no period, no date; no login; two users; year 1 answers                                 | `VolumeChartEndpointTests`                            |
| AC-18        | today's tests, not touched                                                                                 | `ProgressEndpointTests`                               |
| AC-19, 20    | the switch per kind of metrics and what is sent; the message with the number, the form still filled        | `exercises.spec.ts`                                   |
| AC-21, 23    | the legend's looks, no select; nothing chosen with its link, nothing in the period, one point              | `volume-card.spec.ts`                                 |
| AC-22        | the box's rows; closed by a second tap and by another period                                               | `volume-card.spec.ts`                                 |
| AC-24        | each card failing alone, and which requests "Try again" makes                                              | `progress.spec.ts`                                    |
| AC-25        | every point in the table; the drawing and the box inside `aria-hidden`                                     | `volume-card.spec.ts`, `changes-chart.spec.ts`        |
| AC-26        | six lines with long Polish names, one archived, on a phone                                                 | `e2e/progress.spec.ts`                                |
| AC-27        | the Measures specs, their diff read: imports and set-up only                                               | `measures/`, `charts/`, `e2e/measures.spec.ts`        |
| AC-28        | the build's budget and file list; one import of `echarts` in the app's code, by search                     | `npm run build`                                       |
| AC-29        | four WEIGHT + REPS names in the template; the new demo's lines and points, both languages                  | `DemoTemplateTests`, `DemoAccountTests`               |
| AC-30        | the whole flow, twice: English and light, Polish and dark; the iPad both ways up, and a phone              | `e2e/progress.spec.ts`                                |
| AC-31        | both themes, by eye, on the demo and on six lines                                                          | manual, before the merge                              |

## Order of work

Each step ends with every check of the side it touches passing.

1. **The drawing moves** to `features/charts/` and takes any lines; `ChartCard` comes out of `ChangesCard`. Nothing changes
   on screen (AC-27, 28).
2. **The rule**: the shared sum and percentage, the cases, then `VolumeChartRules` (AC-1 to 6).
3. **The option in the API**: migration, request, response, limit, export; the client regenerated (AC-7 to 12).
4. **The endpoint**: `ChartPeriod` moves, then `GetVolumeChart`; the client regenerated (AC-13 to 18).
5. **The demo** (AC-29).
6. **The editor's switch** (AC-19, 20).
7. **The Progress page**: the two cards, then the old code and texts go (AC-21 to 25).
8. **Whole flow**: end-to-end tests, the scope and the notes, every check of both sides, the look in both themes (AC-26,
   30, 31).

## Deploy and risks

- **The migration only adds a column with a default.** The old API works on the new schema, so nothing fails between the
  migration and the new API's start, and going back to the old images needs no migration reverted.
- **An open tab** keeps its old Progress page, whose endpoint stays. Its exercise form leaves the option out, which keeps
  it. `Clients:MinimumVersion` stays.
- **Right after the deploy everyone's chart is empty** until they turn the option on; the card says how.
- **Measures is the page most at risk**, though the task isn't about it: step 1 moves all of its chart. That is why it is a
  step of its own, before anything new.
- **The top set's history is no longer shown anywhere** (the spec's Q7). The endpoint still answers it.
- **The session screen isn't touched**, so `/ipad-check` isn't due.

## Decisions

- 2026-12-23, Q1: a name too long for its row in the tapped box is cut with "…". Accepted: beside the kg and the change a
  name gets about 118 px on a phone, so most long ones are cut there; the marker says which line it is, and the legend
  has the full name. Rejected: the name on a row of its own (a second layout to keep, and the phone isn't the main
  device); names that wrap, with a drawing about 380 px high.
- 2026-12-23, Q2: the drawing gets its axis format in task 75, which brings the first axis that isn't a change in %, km
  from 0. Adding an input then breaks nothing. Rejected: adding it now, with one value in use and its shape a guess.

## Open questions

None.
