---
task: 124
status: approved
---

# 124. Heart rate chart in the activity's details

## Why

The owner wants to see how an activity went, not only its totals (the plan, Activity recordings, 2027-01-01). Task 123 stores what the device
recorded, and nothing shows it yet. This task draws the first value, the heart rate, and with it the frame that task 125 adds power,
cadence and speed to.

## Today

- **The details dialog** (`EntryDetailsDialog`, opened from the start page's week and from History) shows an activity's start, sport, values in
  two columns, source and link to Strava. It opens before it has loaded anything, 512 px wide (radinf-ui's `md`, about 460 px for the content); the
  next size, `lg`, is 768 px. Only the middle scrolls.
- **The API**: `GET /api/activities/{id}` says whether there is a recording (`hasRecording`). `GET /api/activities/{id}/recording` answers it
  as stretches of points, a stretch being the time between two pauses: at most about 1,000 points, each with its seconds since the start and a
  heart rate or null. The list, `GET /api/activities`, says nothing about recordings.
- **Which activities have one**: those from Garmin. The Strava archive's and a demo's have none.
- **The charts** on Measures and Progress are `ChartCard` (the card, its periods, legend, box and table) around `LinesChart`, the only file that
  imports ECharts, loaded apart from the first load. Both work in calendar dates. A finger taps to open a box beside the nearest date; a mouse
  hovers.
- **End-to-end tests** can import an archive's activities, but have no Garmin, so no activity there has a recording.

## Behaviour

**Opening**

- An activity with a recording opens in a wider dialog (Q1). Its values, in four columns where there is room, are there as soon as they are today; the
  chart follows under them, above the source. Until it arrives its place is kept, with a spinner, so nothing moves when it does.
- An activity without a recording looks as it does today and asks for nothing more. So does a session.

**The chart**

- A titled chart, "Heart rate", with one red line over the time since the recording's start, pauses included (Q2). The axis along the bottom names round
  times (`0:30`, `1:00`), the one at the side heart rates in beats per minute.
- The side axis runs around the values, not from 0, where the line would be nearly flat, and covers at least 40 bpm, so a steady ride doesn't look wild.
- **Gaps**: the line breaks at a pause, and where the device lost the heart rate. A value alone between two gaps is a dot.
- Each point is the average of a few seconds (about 7 in a 2-hour ride, 20 in a 5-hour hike), so the line's top can be a little under the
  "Max heart rate" above it. Accepted in task 123 (Q4 there).
- **Without a heart rate** in the recording there is no chart, no title and no message: the kept place goes once the recording has answered.

**Reading a value**

- Touching the chart, or moving a mouse over it, marks the nearest moment that has a heart rate with a vertical line. The time and the heart rate are written in the
  chart's header (Q3): `1:02:15 · 142 bpm`.
- A finger can slide sideways along the chart, and the mark follows (Q4). Sliding up or down scrolls the dialog, also when it starts on the chart.
- What a finger marked stays after it lifts; tapping the mark again (within 12 px of it) takes it away. A mouse's mark goes when it leaves. As on the other charts, an Apple Pencil
  counts as a finger.

**When something fails**

- The recording can't be loaded: "Couldn't load the chart." with a "Try again" of its own, in the chart's place. It asks for the recording only; the values stay.
- The recording is gone by then (404: the activity was deleted in Garmin Connect meanwhile): as without a recording.
- The drawing's own file can't be loaded (after a deploy): today's "Couldn't draw the chart." with "Reload the page".

**Everywhere**

- Both themes and both languages; on an iPad either way up and on a phone, with nothing scrolling sideways. No animation under reduced motion.
- A screen reader gets a sentence in place of the drawing (Q5).

## Acceptance criteria

**Showing it**

- **AC-1** Given an activity with a recording, when its details open, then the values show while the recording loads, with a spinner in the chart's place; then the
  chart is there, between the values and the source. _(web unit test)_
- **AC-2** Given an activity without a recording (`hasRecording` false, null or missing), then the recording isn't asked for and there is no chart. The
  existing tests of the details pass unchanged. _(web unit test)_
- **AC-3** Given a recording without any heart rate, or a 404 for it, then there is no chart, title or message, and the values stay. _(web unit test)_
- **AC-4** Given the recording fails, then the chart's place says so with "Try again", which asks for the recording alone; the dialog's footer still has only Close.
  Given the second answer is good, then the chart shows. _(web unit test)_
- **AC-5** Given the chart's place is waiting, then it is as high as the chart, so the source under it doesn't move when the chart arrives. _(end-to-end)_

**The drawing**

- **AC-6** Given two stretches, then the line has a gap between them; given nulls inside a stretch, then it has a gap there too; given one value between two gaps, then
  it is a dot. _(web unit test, on the drawn paths)_
- **AC-7** Given heart rates of 92 to 171, then the side axis runs around them in round steps; given 140 to 142, then it covers at least 40 bpm. _(web unit test)_
- **AC-8** Given recordings of 18 minutes, 2 hours and 6 hours, then the bottom axis names a few round times, each once, and ends with the recording. _(web unit test)_

**Reading a value**

- **AC-9** Given a touch or a mouse at a place on the chart, then the nearest moment with a heart rate is marked, and the header gives its time and heart rate, also when
  the place is in a gap. In English and Polish. _(web unit test)_
- **AC-10** Given a finger slides sideways, then the mark follows, and stays when it lifts; given a tap within 12 px of the mark, then it goes; given the browser takes the
  finger for a scroll, then the mark is as it was before the touch. Given a mouse leaves, then its mark goes. _(web unit test)_
- **AC-11** Given the mark comes and goes, then nothing else in the dialog moves. _(end-to-end)_

**Dialog and layout**

- **AC-12** Given the list says an activity has a recording, then its dialog opens in the wide size, from the start page and from History; any other activity, and a
  session, opens as today. _(web unit test)_
- **AC-13** Given activities with and without a recording, of two users, then the list says which have one, and the new field is optional in the OpenAPI
  document, where nothing else changes. _(API test, contract checks)_
- **AC-14** Given the chart on an iPad in both orientations and on an upright phone, then it is as wide as the values, nothing scrolls sideways, and the title and
  Close stay on screen. _(end-to-end)_
- **AC-15** Given either theme, then the line stands out from the dialog behind it by at least 3:1. _(end-to-end)_
- **AC-16** A screen reader gets the chart's title and its sentence, and nothing of the drawing. In English and Polish. _(web unit test)_
- **AC-17** ECharts stays out of the first load. _(the build's list of files, checked by hand at the build)_

**Whole flow**

- **AC-18** Given an activity with a recording in the week, when it is opened and the chart is tapped near its end, then the header reads that value. _(end-to-end;
  the API's answers about the recording are replaced in the browser, as no Garmin is there)_
- **AC-19** In production, on the iPad: a ride with pauses and a hike show their heart rate; a finger that starts on the chart scrolls the dialog up and down, and sliding it
  sideways moves the mark. _(manual: Playwright can't make a real finger's scroll in WebKit, and only production has recordings)_

## Out of scope

- Power, cadence, speed, and one mark across several charts: task 125. The map: task 126. The archive's recordings: task 127.
- Heart rate zones, an average line, zooming, and distance along the bottom.
- Anything in the lists that says an activity has a chart.
- Example recordings in the demo account: a demo has no chart.

## Decisions

From the plan (2027-01-01): the chart is under the values; an activity without a recording looks as it does today; the values never wait for the recording; a failed one
has its own "Try again"; pauses are gaps; ECharts stays out of the first load.

Found while reading the code, confirmed by the owner with the spec (2027-01-01):

- **A component of its own beside `LinesChart`**, as the plan recommends. `LinesChart` and `ChartCard` take dates, periods, legends and boxes everywhere; a recording
  has seconds, gaps and a thousand points. Shared: ECharts and its setup, the colours, the fonts and the grid's look, and the texts for failures. Task 125
  reuses the new component for its other values.
- **The red of the charts' palette** (`--chart-red`), the usual colour of a heart rate. Task 125 picks its three to stay apart from it.
- **A lost heart rate is a gap**, like a pause, as the app never draws a value that wasn't measured.
- **The recording is asked for after the details**, which say whether there is one. Asking for both at once would need the list's word for it, which can be out of
  date.
- **Not a small task** by `specs/README.md`, as the API's list gets a field (Q1): a `plan.md` follows.

The owner's answers, 2027-01-01, all as recommended:

- **Q1**: the dialog is wide (768 px) for an activity with a recording, and the list gets an optional `hasRecording`, as the dialog opens before its details have
  loaded. A recording that arrives after the page was loaded shows in the narrow dialog until the next load. Rejected: wide for every activity (hundreds from
  the archive would change for nothing); 512 px for all (tight for four charts and a map); widening once the details arrive (it jumps under the finger).
- **Q2**: elapsed time along the bottom, pauses included, as every recording has it. Rejected: moving time (doesn't match the clock); distance (not in the
  recording, and indoor activities may have none).
- **Q3**: the marked value is in the chart's header, in a place kept for it, so a finger never covers it and task 125's low charts can each show theirs. Rejected: a box
  beside the mark, as on the other charts (it hides much of a low chart).
- **Q4**: a finger taps, or slides sideways, as up to 1,000 moments stand side by side; up and down scrolls the dialog (`touch-action: pan-y`). Rejected: tap only, as on
  the other charts.
- **Q5**: a screen reader gets one sentence: "Heart rate from 92 to 171 bpm, over 2 h 5 min. Lowest at 0:01:10, highest at 1:24:30." Rejected: a table beside it.
- **Q6**: straight lines between the points, an exception to task 86's curves: with a point for nearly every pixel a curve can't be seen. Rejected: curves.

## Open questions

None.

## Scope changes

To apply to `project-scope.md` when built:

- **Strava → Activities in the history**: a new entry: "An activity with a recording (Garmin) opens in a wider dialog and has a heart rate chart under its values (task 124):
  over the elapsed time, with gaps at pauses and where the heart rate is missing. Touching it, sliding a finger sideways or hovering gives the value at a moment, in the chart's
  header. Without a heart rate there is no chart; one that can't be loaded has its own 'Try again'. A screen reader gets a sentence."
- **Garmin → Recording**: "Nothing shows it yet" becomes "The activity's details draw its heart rate (task 124); the rest doesn't show yet".
- **Body measures → Weight over time and Measures over time**: "on every chart of the app" gets the exception of Q6, and the rule that a tap opens a box names the
  recording's chart as the other way (Q3, Q4).
- **Tech stack and hosting → Charts**: the recording's chart is a second component drawn with ECharts, loaded apart from the first load like the first.
