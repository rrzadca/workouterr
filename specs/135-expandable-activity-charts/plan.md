---
spec: spec.md
status: approved
---

# Plan: 135. Expandable activity charts with averages

## Approach

- **The averages are made when the recording is read.** A new pure rule in the domain gives the heart rate's, the power's and the cadence's from every sample. The endpoint adds the two things that come from the activity:
  the source's heart rate, and the distance over the moving time. Nothing is stored, so there is no migration.
- **Four flat, optional fields** in the recording's answer: `averageHeartRate`, `averagePower`, `averageCadence`, `averageSpeed`, in the units of the points. The browser converts and writes them with the code that
  already does it for the readings.
- **A collapsed chart's drawing isn't on the page** (`@if`), instead of being hidden. Expanding makes a new one, which measures its real width and draws the mark with its first render, as the
  component already does. All the charts' side labels are still given to each drawing, the collapsed ones' too, so expanding one never moves the others.
- **What is open is worked out, not stored**: the user's own choice for that chart if there is one, else "no map, or the first chart". So it needs no reset when the recording arrives.

Alternatives not taken:

- Hiding a collapsed drawing with CSS: ECharts would measure a width of 0 and have to be resized on opening, and three unseen drawings would follow every move of the mark.
- Averages weighted in the browser, or in SQL: the browser has only the points (the spec's Q1), and the rule would be out of reach of the domain cases in SQL.
- `rad-button` for the arrow: it has no way to put `aria-expanded` on its button. The app already has native buttons where radinf-ui has none that fits.

## Changes

- **Domain** (`api/src/Workouterr.Domain/Recordings/`, through the `domain-rule` skill):
  - `contracts/domain-cases/recording-averages.json`, new: `input` has the samples and the pauses, `expected` the three averages, a missing one left out.
  - `RecordingAverageRules.Of(samples, pauses)` → `RecordingAverages(HeartRate, Power, Cadence)`. Each is the sum of value × seconds over the sum of seconds, over the samples whose value is above 0. A sample's seconds last until the
    next sample of its stretch; the last one has 1.
  - Cutting the samples at the pauses (`Split`, private in `RecordingPointRules`) moves to an internal class that both rules use, so an average and a drawing can't disagree on what a pause is. The existing cases guard the move.
- **API** (`Features/Activities/`, through the `api-change` skill):
  - `ActivityRecordingResponse`: the four fields, nullable with `= null`, which makes them optional in the document, as `HasRecording` is. `From` also takes the activity, and reads the samples once for both rules.
  - `GetActivityRecording`: reads the recording with its activity in one query (a join). The 404s stay as they are.
- **Contract**: regenerate `contracts/openapi/workouterr.json` and `web/projects/api-client`; the diff must only add.
- **Web, `recording-values.ts`**: `RecordedValue` gets `header`, the name with its average or the name alone. Each `ValueShape` says how the API's unit becomes the screen's in one place, used for the points and for the average. The
  average doesn't go through `formatReading`, which reads "–" for a pace slower than 20:00.
- **Web, `ActivityRecording`**:
  - The header is 44 px high (`h-11`): name with average, reading, arrow. By the width of its container (`@container`, from 600 px, as in the other cards) they are on one line; below that the reading has the second of two
    rows, whose height is fixed, there or not.
  - The arrow: a native `button` of 44 × 44 px with the `chevron-down` icon, turned when expanded, in the look of the arrow on Settings' cards. `aria-label` names the chart and never changes; `aria-expanded` tells the state.
  - `choices`, a signal with what the user opened or closed, by the value's name. So a change of language, which makes the charts' texts again, keeps it, and closing the dialog forgets it with the component.
  - The place kept while loading: 196 px in place of 176 (header 44, space 8, drawing 144).
- **Texts** (`en.json`, `pl.json`, `activities.recording`): `withAverage` ("{{title}}: avg {{value}}", "{{title}}: śr. {{value}}") and `chart`, the arrow's name ("Chart: {{title}}", "Wykres: {{title}}").
- **End-to-end**: `recordings.ts` gives its made-up recordings averages; `activity-recording.spec.ts` gets the tests below.
- **Docs**: the spec's scope changes in `project-scope.md`; `Recordings/` in `api/CLAUDE.md`; `Features/Activities/CLAUDE.md` (the endpoint); `features/charts/CLAUDE.md` (the last section: header, collapsing); the charts of a recording in
  `docs/design/README.md`.

`RecordingLineChart` doesn't change.

## Decided here

The spec leaves these open; approving the plan confirms them.

- **How averages are rounded on screen**: heart rate, power and cadence to whole numbers, speed to one decimal, pace to whole seconds. A marked reading can have a decimal in its cadence (`88.5 rpm`), as a point is already
  averaged; for the average of a whole ride it is noise, and Garmin shows whole ones.
- **What the API sends**: whole heart rate and power from the recording, the source's heart rate as stored, cadence to 2 decimals and speed to 4. Rounded more, a cadence doubled on foot, or a speed turned into a pace, could come out one off.
  The source's heart rate is rounded only by the browser, as among the values above, so both always read the same.
- **The opening isn't animated**, except for the line, which ECharts draws in as it does today (not with "reduce motion").

## Tests

Each is written first and seen failing, except those marked "guard", which fix behaviour that already holds.

| Criterion | Test | Where |
| --------- | ---- | ----- |
| AC-1 | cases: "samples a second apart: the plain mean", "zeros count in neither the power nor the cadence" | `recording-averages.json`, run by `RecordingAverageTests` |
| AC-2 | cases: "a missing value's time counts in no average of it", "no value, or only zeros: no average", "no samples: no averages" | the same |
| AC-3 | cases: "neither a pause nor a sample within it counts", "a sample alone between two pauses counts for a second" | the same |
| AC-4 | case: "samples not a second apart: each counts until the next one" | the same |
| AC-5 | `ALongRecording_HasTheAveragesOfEverySample`: values for which the mean of the points would differ | `ActivityRecordingEndpointTests` |
| AC-6 | `AverageHeartRate_IsTheSources_ElseTheRecordings` (theory: a value, null, 0) | `ActivityRecordingEndpointTests` |
| AC-7 | `AverageSpeed_IsTheDistanceOverTheMovingTime` and `…_IsMissing_WithoutEither` (theory: null and 0 of each) | `ActivityRecordingEndpointTests` |
| AC-8 | `WithoutPower_OnlyItsAverageIsNull`; the contract's diff only adds | `ActivityRecordingEndpointTests`; `check-openapi.sh`, `check-api-client.sh` |
| AC-9 | the headers of a bike, a run, a walk and any other sport, in both languages | `recording-values.spec.ts` |
| AC-10 | both legs' steps; a pace that would read `4:60`; an average slower than 20:00 | `recording-values.spec.ts` |
| AC-11 | no fields at all, and one of them null: the name alone, and the chart still drawn and marked | `recording-values.spec.ts`, `activity-recording.spec.ts` |
| AC-12 | 142.5 in the details and in the recording: both read 143 bpm | `entry-details-dialog.spec.ts` |
| AC-13 | open at first: with a track, with a track and no heart rate, the map's file failing, no track, a virtual ride | `activity-recording.spec.ts` |
| AC-14 | the arrow takes the drawing away and brings it back; header, sentence and the other charts stay | `activity-recording.spec.ts` |
| AC-15 | a mark is read in collapsed headers, stays when its own chart collapses, and is given to a chart expanded later | `activity-recording.spec.ts` |
| AC-16 | a language change keeps the choices; closing and opening again forgets them | `activity-recording.spec.ts`; `entry-details-dialog.spec.ts` |
| AC-17 | the arrow's name in both languages, and `aria-expanded` in both states | `activity-recording.spec.ts` |
| AC-18 | with a map: one drawing; another expanded, a moment marked; equal ends and the mark at the same place in both | `e2e/activity-recording.spec.ts` |
| AC-19 | the existing test of the places, now on an iPad and a phone, and with a chart collapsed and expanded | `e2e/activity-recording.spec.ts` |
| AC-20 | in Polish with a mark, on an iPad both ways up and a phone: no part cut off or over another, arrows of 44 px, nothing wider than the dialog | `e2e/activity-recording.spec.ts` |
| AC-21 | manual, by the owner after the deploy | |

Existing tests that change: the e2e one that compares the loading place with the drawing, as above. The other tests of the charts have no track, or only one chart, so all theirs stay open; they must pass as they are.

## Order of work (every step ends green)

1. The domain: move `Split` with the existing cases passing, then the new cases, seen failing, then the rule (AC-1 to AC-4).
2. The endpoint and its tests, then the contract and the client (AC-5 to AC-8).
3. The header's texts in `recordedValues` (AC-9 to AC-11).
4. The header's layout with the average, and the higher place kept while loading (AC-12).
5. The arrow and collapsing (AC-13 to AC-17).
6. The end-to-end tests (AC-18 to AC-20), with pictures in both themes to look at.
7. The scope and the notes, then every check: `dotnet build`, `dotnet test`, `dotnet format --verify-no-changes`; web lint, build, unit tests and `npm run e2e`.

## Deploy and risks

- **No migration, configuration or work on the server.** Recordings stored earlier have their averages at once.
- **Old and new together**: an open tab from before ignores the new fields; the new app with an old API (a rollback of the API alone) shows the names without averages.
- **The cost of a request**: one more pass over samples that are read anyway, about 10,000 for a three-hour ride. No extra query.
- **Most likely to go wrong**: the two rows on a phone in Polish, where AC-20 measures each part, and the 20 px more per open chart, which can move what existing e2e tests tap.
- **Not provable here**: a real finger on the arrow and on a chart expanded later. Worth a look on the iPad after the deploy, together with AC-21. The session screen doesn't change, so no `/ipad-check` is due.

## Open questions

None.
