---
spec: spec.md
status: approved
---

# Plan: 124. Heart rate chart in the activity's details

## Approach

- **Three layers, each testable alone**: pure functions turn the recording into a line, two axes and a sentence (`recording-line.ts`); a drawing
  component knows pixels and pointers, but not heart rates (`RecordingLineChart`); a component in the dialog asks for the recording and owns the title, the
  reading and the messages (`ActivityRecording`). Task 125 gives the second other values, and binds one mark to several of them.
- **The drawing is loaded in a `@defer` block**, as `LinesChart` is. The block waits for the recording (`when`), while its file is fetched at once
  (`prefetch on immediate`), so the two load side by side.
- **What both drawings share moves out of `LinesChart`** into `chart-drawing.ts`: the registered parts of ECharts, the grid, and the look of the axes. Rejected:
  a copy, which would drift; making `LinesChart` take seconds too, as its dates, boxes and markers are in every part of it (the spec's decision).
- **The mark is changed alone**: moving it sends ECharts only the vertical line, not the thousand points again.
- **The dialog's size is chosen in one place**, `openEntryDetails`, which the start page and History both call. Today each opens the dialog itself.

### Checked before writing this (2027-01-01)

With a throwaway page outside the repository, ECharts 6.1 and made-up points, in Playwright's WebKit on a Mac as an iPad:

- **Gaps**: a null breaks the line, and a null row put between two stretches does the same for a pause.
- **A value alone between two gaps isn't drawn** when a line has no markers (`showSymbol: false`), so it would silently be missing. With markers on, and the marker `none` on
  every other point, only the lone ones get a dot.
- **Round times**: `customValues` puts labels exactly where they are asked for, and none at the axis's end: 0:00 to 2:00 in half hours for a recording of 2:05:30.
- **Speed**: 1,000 points are drawn in about 3 ms, and moving the mark takes under 1 ms, so it can follow a finger. A real iPad is slower; AC-19 covers it.
- **A tap's events** are `pointerdown`, `pointerup` and `pointerleave`, all `touch`, then a `click` that says `mouse`. So the new drawing listens to pointer events only and never to
  `click`, and only a mouse's leaving clears the mark.

Worked out from the tokens, not seen on screen: in the dark theme the red has a contrast of about 3.03:1 with the dialog, just over AC-15's 3:1.

## Changes

### API (through the `api-change` skill)

- `ActivitySummaryResponse.HasRecording`, `bool? = null`, so optional in the document, as in the details. `ListActivities` fills it with an `EXISTS` on
  `activity_recordings` in the same query. Its key is the activity's ID, so the samples aren't read. No migration.
- The OpenAPI document and the client, regenerated.

### Web: the drawing (`features/charts/`)

- `recording-line.ts`, pure:
  - the line's rows `[seconds, value or null]`, with a null row between two stretches, and which of them stand alone;
  - `heartRateAxis`: `axisAround` (exported from `chart-format.ts`) in whole beats, at least 40 shown, steps of at least 10: 92 to 171 gives 80 to 180 in
    steps of 20;
  - `timeAxis`: from 0 to the last second, with labels at the smallest of 1, 2, 5, 10, 15 and 30 minutes, 1, 2, 3, 6 and 12 hours that needs at most six steps: 5 minutes for a
    recording of 18, half an hour for 2 hours, an hour for 6. A recording of a single moment gets an axis of a minute;
  - `nearestMoment` (among those with a value), the lowest and highest with the first time of each, and the two ways a time is written (`1:00`, `1:02:15`).
- `chart-drawing.ts`: taken out of `LinesChart`, with no change in what it draws. Only the two drawings import it, so ECharts stays out of the first load.
- `recording-line-chart/` (`RecordingLineChart`): straight lines, 2 px; hidden from screen readers; redrawn for a new theme, language or size; no animation under reduced
  motion. `markedSeconds` is a `model`, a signal that the parent and the drawing both write. The pointers:

  | Event                                 | What happens                                                                             |
  | ------------------------------------- | ---------------------------------------------------------------------------------------- |
  | a mouse moves, leaves                 | marks the nearest moment; clears the mark                                                |
  | a finger or a pen presses             | remembers the mark as it was; draws nothing yet, so a scroll doesn't flash a mark        |
  | it moves more than 6 px sideways      | it is a slide: the mark follows until it lifts, and then stays                           |
  | it lifts without a slide              | it is a tap: marks the nearest moment, or clears a mark within 12 px (Q1)         |
  | the browser takes it (`pointercancel`) | it was a scroll: the mark is again as it was                                            |

  `touch-action: pan-y` on the drawing leaves up and down to the browser and gives sideways to the chart. A second finger is ignored.

### Web: the dialog

- `features/activities/activity-recording/` (`ActivityRecording`): takes the activity's ID and asks for `/recording`.
  - Its frame is the same in every state: a header line (the title, and the reading at the right), and 192 px under it for the spinner, the drawing or a message. So
    nothing moves when one replaces another, nor when the mark comes and goes.
  - Without a heart rate, or after a 404, the whole component is hidden, so it leaves no gap in the column either.
  - The title is an `h3`. The reading is hidden from screen readers, which get the title and the sentence.
- `ActivityDetails`: a slot (`<ng-content>`) between the values and the source, so it still loads nothing itself; the dialog puts `ActivityRecording` there when the details say
  `hasRecording`. Its values are in four columns from 600 px of its own width (a container query): the wide dialog has about 718 px, today's 462 px.
- `EntryToShow.hasRecording`, and `openEntryDetails(dialog, data)` beside the dialog: `lg` with a recording, else `md`. `WeekRow` passes the list's value on; `Home`
  and `History` call the function, History also for an entry opened from the address.
- Translations: the chart's title and its sentence, in both languages. The unit (`activities.heartRate`) and the failures (`charts.*`) exist.

### End-to-end

- `e2e/recordings.ts`: a made-up recording, and a helper that lets the browser see it on an imported activity: it changes `hasRecording` in the real answers of the list and the
  details, and answers `/recording` itself.
- `e2e/activity-recording.spec.ts`: the flows below.

### Docs

- `project-scope.md`: the spec's Scope changes.
- `features/charts/CLAUDE.md` (two drawings now, and what they share), `features/history/CLAUDE.md` (the slot, the size, `openEntryDetails`), the API's `Features/Activities/CLAUDE.md`
  (the list's field), `docs/design/README.md` (one more chart the mockups lack).

## Tests

Specs of the dialog and of `ActivityRecording` put a fake in place of the drawing, as `charts.testing.ts` does; only the drawing's own spec runs ECharts.

| Criterion | Test | Where |
| --------- | ---- | ----- |
| AC-1 | the values with a spinner while the recording is open; then the chart, between the values and the source | `entry-details-dialog.spec.ts` |
| AC-2 | `hasRecording` false, null and missing: no request (`httpTesting.verify`), no chart; the existing tests unchanged | the same |
| AC-3 | no heart rate; 404: nothing of the chart, the values there | `activity-recording.spec.ts` |
| AC-4 | 500, "Try again" asks for the recording alone, then the chart; the footer has only Close | `activity-recording.spec.ts`, `entry-details-dialog.spec.ts` |
| AC-5 | the recording's answer held back: the source is at the same place before and after | `e2e/activity-recording.spec.ts` |
| AC-6 | the pieces of the drawn path at a pause and at nulls; one dot for a lone value, none elsewhere | `recording-line-chart.spec.ts`, `recording-line.spec.ts` |
| AC-7, AC-8 | the axes' ends and steps for the spec's values, a single value and a single moment; the drawn labels | `recording-line.spec.ts`, `recording-line-chart.spec.ts` |
| AC-9 | the nearest moment, also from a gap; the reading in both languages | `recording-line-chart.spec.ts`, `activity-recording.spec.ts` |
| AC-10 | each row of the pointers' table, as made-up pointer events | `recording-line-chart.spec.ts` |
| AC-11 | the places of the title, the drawing and the source, with and without a mark | `e2e/activity-recording.spec.ts` |
| AC-12 | the dialog's size from the start page, from History by a tap and by the address; a session's | `home.spec.ts`, `history.spec.ts` |
| AC-13 | the list with and without a recording, and of another user; the document's diff | `ActivityEndpointTests`, `check-openapi.sh`, `check-api-client.sh` |
| AC-14 | both iPad projects and a 390 px phone: the chart as wide as the values, no sideways scroll, the title and Close in view | `e2e/activity-recording.spec.ts` |
| AC-15 | the drawn line's colour against the dialog's, in both themes (`expectColoursApart`) | the same |
| AC-16 | the title and the sentence in both languages; the drawing and the reading `aria-hidden` | `activity-recording.spec.ts` |
| AC-17 | the list of files of `npm run build`: ECharts only among the lazy ones | by hand, at the build |
| AC-18 | the week, the activity, a tap near the chart's end, the reading | `e2e/activity-recording.spec.ts` |
| AC-19 | a ride with pauses and a hike on the iPad | by hand, after the deploy |

## Order of work

Each step starts with its tests, seen failing (step 2 has none of its own), and ends with every check of the sides it touches passing.

1. The list's `hasRecording`; the OpenAPI document and the client.
2. `chart-drawing.ts` out of `LinesChart`: its existing tests prove that nothing changed.
3. `recording-line.ts`.
4. `RecordingLineChart`: the drawing first, then the pointers.
5. `ActivityRecording`, its translations, and the slot and columns of `ActivityDetails`; the dialog shows it.
6. `openEntryDetails`, `EntryToShow.hasRecording`, and the wide dialog from both pages.
7. The end-to-end tests, with screenshots in both themes and on a phone, looked at.
8. The docs, the build's list of files, then every check of both sides and `npm run e2e`.

## Deploy and risks

- **No migration, configuration or server change.** An open tab keeps working: it ignores the new field and opens the dialog as before. Rollback needs nothing either.
- **The finger is the one thing no test proves**: the unit tests send made-up events, and Playwright can't make a real scroll in WebKit. If Safari gives up a slide too easily, or a
  scroll leaves a mark, it shows only on the iPad (AC-19).
- **The red's margin in the dark theme is small** (about 3.03:1). If the browser's own colours fail AC-15, the value of `--chart-red` needs a change, which also touches the measures'
  and rides' charts: their colour tests run again then.
- **`LinesChart` is touched** (step 2), so the end-to-end tests of Measures and Progress are part of this task's checks.
- **The list's query** gets one more lookup per activity, by key. History reads every activity at once (hundreds), so its time is compared before and after at the build.
- The session screen doesn't change, so `/ipad-check` isn't due.

## Decisions

The owner's answer, 2027-01-01, as recommended:

- **Q1**: a tap within 12 px of the mark takes it away, as up to 1,000 moments share about 650 px and no finger hits the same one twice. To move the mark by
  less than that, slide. Rejected: 22 px (a tap meant for a moment nearby would often clear the mark); only the very same moment (almost impossible to hit).

## Open questions

None.
