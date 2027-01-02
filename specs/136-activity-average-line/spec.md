---
task: 136
status: approved
---

# 136. Average line on the activity charts

## Why

Since task 135 each chart of an activity's recording has its average in the header, as a number. The owner asked on 2027-01-02 to see it on the drawing too: a dashed grey line at that height, which shows at a glance
what was above the average and what below, and a toggle to hide it.

## Today

- **The charts.** Up to four under an activity's values: heart rate, power, cadence, and speed (pace for a run). Each has a header of 44 px over a drawing of 144 px, and collapses to its header. With a map only the
  first starts expanded.
- **The header** has the name with the average, the reading at the marked moment (`1:02:15 · 142 bpm`), and the arrow at the right. From 600 px of its own width they are on one line. Narrower, the reading has a second line,
  whose place is always kept, so nothing moves as the mark comes and goes.
- **The average** comes from the API and can be missing (an API from before task 135, or a speed without a distance or a moving time). Then the header has only the name.
- **The axes.** Power, cadence and speed start at 0; the heart rate's runs around its values. The pace has faster at the top and ends at 1.5 times the median pace at most; slower moments are drawn along the bottom edge.
- **The lines on a drawing**: thin light ones across at the axis's steps, the value's own in colour, and a thin solid grey one down at the marked moment. Nothing is dashed. On the app's other charts dashes mean a trend.
- **Toggles in the app**: the exercise editor has two of radinf-ui's switches, each with its text beside it.

## Behaviour

**The line**

- Each expanded chart with an average has a dashed grey line across it, at the height of the average its header reads. It is there as soon as the chart is drawn.
- On a pace chart it is at the pace's height too, with faster above it and slower below.
- It lies over the value's line and under the marked moment's. Touching and sliding work as before.
- An average past the end of the axis is drawn along that end, as the value's line is. It never leaves the drawing.

**The toggle**

- "Show average value" ("Pokaż średnią"), on at first, is in the header, left of the arrow. Off takes that chart's line away; on brings it back. The other charts don't change, and neither do the axis, the value's line or the mark.
- The average in the header stays when the line is off.
- On a phone the toggle has no text, only the switch.
- A collapsed chart has no toggle. Expanded again, its toggle and line are as they were left.
- A chart without an average has neither the line nor the toggle.
- Each opened activity starts with every line on. A change of the language or the theme, or turning the iPad, keeps the choices.

**The header**

- It is still 44 px high, so the place kept while the recording loads doesn't change.
- From wide to narrow: everything on one line, the reading left of the toggle; then the reading on its second line; then the toggle without its text.

**Screen readers** hear a switch that says which chart it is for ("Show average value: Heart rate") and whether it is on. The line itself is hidden from them, as the whole drawing is; the average is in the heading.

## Acceptance criteria

**The line**

- **AC-1** Given a chart with an average, when it is drawn, then a dashed grey line runs from one side of the drawing to the other at the average's height. _(web unit test)_
- **AC-2** Given a run, then the line is at the average pace's height on the axis that has faster at the top. _(web unit test)_
- **AC-3** Given an average past either end of the axis, then the line is at that end. _(web unit test)_
- **AC-4** Given no average, then there is no line. _(web unit test)_
- **AC-5** Given the line, when a moment is marked, moved and cleared, then the line stays as it is; when the theme changes, then it takes the new theme's grey. _(web unit test)_
- **AC-6** Given each value, then the line's height is the number the header reads, in the unit of the sport: both legs' steps on foot, min/km for a run. _(web unit test)_

**The toggle**

- **AC-7** Given an activity is opened, then every expanded chart with an average has its toggle on and its line. _(web unit test)_
- **AC-8** When a toggle is turned off, then only its own chart loses the line, and the header keeps the average; turned on again, the line is back. _(web unit test)_
- **AC-9** Given a collapsed chart, then it has no toggle; given its line was off before it was collapsed, when it is expanded, then the line is still off. _(web unit test)_
- **AC-10** Given an answer without the averages, or without one of them, then that chart has no toggle and no line, and works as before. _(web unit test)_
- **AC-11** Given a line turned off, when the language changes, then it stays off; when the activity is opened again, then it is on. _(web unit test)_
- **AC-12** The toggle's name says which chart it is for, in both languages, and begins with the text on screen. _(web unit test)_

**On the screen**

- **AC-13** Given an activity with a recording, on an iPad and on a phone, when one chart's toggle is tapped, then its line goes and the others' stay, nothing moves, and a moment marked afterwards is read in every header. _(end-to-end)_
- **AC-14** Given an iPad in both orientations and a phone, in Polish with a moment marked, then no part of a header is cut off or over another, the toggle and the arrow are at least 44 px both ways, the header is 44 px high,
  and nothing scrolls sideways. _(end-to-end)_
- **AC-15** In both themes the line can be told from the axis's steps, the value's line and the marked moment's: at least 3:1 against the dialog's background. _(end-to-end for the contrast; the pictures, looked at by the owner)_

## Out of scope

- The line's value written on the drawing: it is in the header.
- An average line on the charts of Progress and Measures.
- Any other average, such as of the part on screen, or of the work intervals.
- The API: task 135 brought the averages, and nothing changes there.

## Decisions

From the plan (2027-01-02): a horizontal line at the average in each chart, dashed and grey, the same average as in the header; a "Show average value" toggle, on by default, in the header line on the right.

The owner's answers, 2027-01-02, all as recommended:

- **Q1: the reading is left of the toggle**, and on its second line where there is no room. One line needs about 670 px in Polish (name 195, reading 202, toggle 190, arrow 44, and the gaps), so the change to two lines moves
  from 600 px to about 680. Rejected: always on the second line, though a wide iPad has the room.
- **Q2: each toggle is for its own chart**, as it is in each header. Rejected: all at once, four copies of one switch.
- **Q3: the choice isn't remembered**: each opened activity starts with the lines on, as it starts with the same charts open (task 135). Rejected: remembered on the device.
- **Q4: the average in the header stays with the toggle off**, which is only for the line. The price: "Show average value" stands beside a value that is shown either way. Rejected: hiding both.
- **Q5: a collapsed chart has no toggle, but on one line its place stays empty**, so the readings of open and collapsed charts stay under one another. Rejected: the reading moving into its place; a toggle with no line to hide.
- **Q6: on a phone the switch has no text.** The header has 320 px there; the longest name with its average takes up to 195 and the arrow 44, which leaves 57 for the toggle. The switch is 44 wide, the text 129 more in English. Rejected:
  a line of its own with the text (44 px more for each open chart, and another place to keep while loading); a short text, which doesn't fit either.
- **Q7: an average past the end of the axis is drawn along that end**, as the value's own slow moments are; the header has the true number. It can happen to a run with a lot of standing that wasn't paused. Rejected: no line,
  with the toggle on and nothing to see; a longer axis, which one long stop would flatten the run on.
- **Q8: the dashed grey of the trend over the bars on Progress, over the value's line**: 6.3:1 against the background in the light theme and 5.5:1 in the dark one. Under the power's line, which jumps around its average, it would hardly be
  seen. Dashes then mean a trend on the other charts and the average here; no chart has both. Rejected: the marked moment's grey, softer in the light theme (3.9:1).

## Open questions

None: the owner settled the eight on 2027-01-02 (Decisions).

## Scope changes

To apply to `project-scope.md` when built, in **Strava → Activities in the history**, after the average in the header:

- "The average is a dashed grey line across the chart too (task 136, 2027-01-02), along the axis's end when it is past it. A "Show average value" toggle in the header, on at every opening, hides the line of its own chart; the average in the
  header stays. A collapsed chart has no toggle, and a chart without an average has neither."

## Plan

A small task (web only, no API or schema change), so the plan is here.

**Approach.** The average becomes one more number in the data `recordedValues` makes, already in the unit on screen. The drawing gets it as an input, null for no line, so it still doesn't know what an average is for or
that a toggle exists. `ActivityRecording` keeps what was turned off and passes the number or null. Rejected: a second data line with the same value at every point, which would need the recording's gaps and its own
ends; an HTML line laid over the drawing, which would have to work out ECharts' heights again after every resize.

**Changes**

- `features/activities/recording-values.ts`: `RecordedValue` gets `average`, the number behind the header's text, or null. Both come from one call of `shownAverage`, so they can't disagree.
- `features/charts/recording-line.ts`: a pure function that keeps a value within an axis's two ends, next to `lineWithin`.
- `features/charts/recording-line-chart/`: an optional input for the line's height, and a series `average` with an ECharts `markLine` at it, between the value's line and the mark. Its colour is the token `--chart-total-trend`, read again with the theme. The
  mark still updates alone, by its own `id`.
- `features/activities/activity-recording/`: a signal with the names of the values whose line is off, gone with the component, as `choices` is. In the header radinf-ui's `rad-form-input-switch`, `size="lg"`, whose track is 44 px wide. Its tap height comes from
  `--rad-line-height` set on it alone, as on the top bar's Active / Archived choice, and its text size from `--rad-font-size-md`. Container queries choose between the three layouts.
- Texts (`en.json`, `pl.json`, `activities.recording`): the toggle's text, and its name with the chart's title.
- Notes: the last section of `features/charts/CLAUDE.md` (the line, the header, and that dashes mean the average here), the charts of a recording in `docs/design/README.md`, and the scope changes above.

**Tests**, each written first and seen failing:

| Criterion | Where |
| --------- | ----- |
| AC-1 to AC-5 | `recording-line-chart.spec.ts`, which runs ECharts; the ends of the axis also in `recording-line.spec.ts` |
| AC-6 | `recording-values.spec.ts` |
| AC-7 to AC-12 | `activity-recording.spec.ts`; opening again in `entry-details-dialog.spec.ts` |
| AC-13 to AC-15 | `e2e/activity-recording.spec.ts`: the tests of the places, of the headers in Polish and of the colours, extended |

**Order of work**, every step green: the number in `recordedValues`; the line in the drawing; the toggle and its state; the three layouts of the header; the end-to-end tests with pictures in both themes; the scope and the notes, then
`npm run lint`, `npm run build`, `npm test -- --watch=false` and `npm run e2e`.

**Deploy and risks**

- No migration, configuration or work on the server. With an older API there are no averages, so no lines and no toggles.
- Most likely to go wrong: the header's widths between the phone and the iPad, where AC-14 measures each part, and the switch's tap height, which leans on the library's line height.
- The existing end-to-end tests look for straight lines in the drawings: the new one starts and ends with the axis's, so they should hold, but they are the first to look at if one fails.
- Not provable here: a real finger on the switch. Worth a look on the iPad after the deploy; the session screen doesn't change, so no `/ipad-check` is due.
