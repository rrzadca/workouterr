---
task: 125
status: done
---

# 125. Power, cadence and speed charts

## Why

The owner wants to see an activity's heart rate, power, cadence and speed (the plan, Activity recordings, 2027-01-01). Task 124 drew the heart rate. This
one adds the other three, with one marked moment across them, so that a climb or a sprint can be read in every value at once.

## Today

- **The details dialog** of an activity with a recording is 768 px wide. `ActivityRecording` stands between the values and the source: a header line (the title, and the
  marked value at the right) over a drawing 192 px high. It asks for the recording, and reads only the heart rate from it.
- **While it loads** the title says "Heart rate" over a spinner, in a place as high as the chart, so the source under it doesn't move. Without a heart rate
  nothing is left of it, even when the recording has other values.
- **The drawing** (`RecordingLineChart`) knows pixels and pointers, not what the value is: it takes a line, a colour, an axis and a marked moment, which it shares
  with its parent. It was made for more values.
- **The API already answers all four**, in about 1,000 points: power in whole watts, speed in metres a second, and cadence in turns a minute, which on foot
  are the steps of one leg. A value that wasn't recorded is null; a real 0 is 0. Each point is an average of a few seconds (7 in a 2-hour ride), with the zeros in it.
- **The details answer the sport type** (`Run`, `GravelRide`), so the browser can choose the units.
- **What the owner's files hold** (task 123): the gravel, Zwift and MyWhoosh rides have all four values; the hike has no power.

## Behaviour

**The charts**

- Under the values: heart rate, power, cadence and speed, in that order, each a chart of its own with its title, one under another (Q1). Each is there only when the
  recording has that value.
- A value that is 0 all along has no chart either (power from an app without a power meter), as the details leave out a value of 0.
- All of them have the same time along the bottom, and their drawings start and end at the same place from side to side, so a moment is at the same place in each.
- All are equally high, and lower than today's one (Q2).
- Gaps are as for the heart rate: at a pause, and where that value is missing. Zeros while coasting are drawn as zeros (Q3).

**Units**

| Value      | Bikes     | Runs (road, trail, virtual)  | Walks and hikes     | Any other sport, or an unknown one |
| ---------- | --------- | ---------------------------- | ------------------- | ---------------------------------- |
| Power      | `187 W`   | `187 W`                      | `187 W`             | `187 W`                            |
| Cadence    | `88 rpm`  | `172 spm`, both legs' steps  | `108 spm`, the same | `28 /min`                          |
| Speed      | `27.4 km/h` | as pace: `5:12 min/km`     | `4.8 km/h`          | `9.6 km/h`                         |

- Power, cadence and speed have an axis from 0: twice as high is twice as much.
- **Pace** (Q4) has an axis of its own: faster is higher, and it runs around the values, not from 0. Standing still would be an endless pace, so the axis never goes slower than one and a
  half times the run's median pace. Anything slower runs along the bottom edge.

**Reading a moment**

- Touching, sliding on or hovering over any chart marks the nearest moment that has that chart's value. The vertical line stands at that moment in every chart, and each header gives the
  time and its own value: `1:02:15 · 187 W`.
- A chart without a value at that moment reads `1:02:15 · –`.
- A pace slower than 20:00 min/km reads `–` too: it is standing, not running.
- A tap within 12 px of the mark takes it away, on whichever chart. The rest is task 124's: what a finger marks stays, a mouse's mark goes when it leaves, up and down scrolls the dialog.

**Loading and failing**

- The recording is asked for once, and fails as one: one "Couldn't load the chart." with one "Try again".
- While it loads, the place of one chart is kept, with a spinner (Q5). Until it has loaded, nothing says "Heart rate", as it may have none.
- A recording with none of the four values leaves nothing, as today without a heart rate.

**Everywhere**

- Both themes, both languages, an iPad either way up and a phone, as task 124.
- A screen reader gets each chart's title and one sentence: "Power up to 612 W, over 2 h 5 min. Highest at 1:24:30." For a pace: "Fastest pace 4:42 min/km, over 45 min, at 0:31:10." The
  heart rate's sentence stays. The lowest is left out of the new ones, as it is nearly always 0.

## Acceptance criteria

**Which charts**

- **AC-1** Given a ride with all four values, then there are four charts, in the order heart rate, power, cadence, speed. _(web unit test)_
- **AC-2** Given a walk without power, then there are three and nothing stands for the power; given no heart rate but other values, then the others show. _(web unit test)_
- **AC-3** Given a value that is null or 0 in every point, then it has no chart; given none of the four, or a 404, then nothing of the charts is left. _(web unit test)_

**Units and axes**

- **AC-4** Given each kind of sport in the table, and a sport without a type, then the cadence and the speed have its unit, and the cadence on foot is doubled. In English and Polish. _(web unit test)_
- **AC-5** Given a speed of 3.21 m/s, then a run reads `5:12 min/km` and a walk `11.6 km/h`; given a pace that rounds up to a whole minute, then it reads `5:00`, never `4:60`. _(web unit test)_
- **AC-6** Given power, cadence or speed, then the axis starts at 0 and ends above the highest value. _(web unit test)_
- **AC-7** Given a run with a stop, then the pace's axis has the faster end at the top, ends at most at 1.5 times the median pace, and the stop is drawn along its bottom edge, not below it;
  given a run without a stop, then the axis only runs around its paces. _(web unit test)_
- **AC-8** Given zeros while coasting, then the line goes down to 0 and doesn't break; given nulls or a pause, then it breaks. _(web unit test)_

**The shared moment**

- **AC-9** Given four charts, when a moment is marked on any one of them, then all four have the line there, and each header gives the time and its value; when it is taken away on
  another one, then it goes from all. _(web unit test)_
- **AC-10** Given a marked moment that lacks one of the values, or a pace slower than 20:00 min/km, then that header reads the time and `–`. _(web unit test)_
- **AC-11** Given charts with labels of different widths, then their drawings start and end at the same place from side to side, and the marked line is at the same one in all. _(end-to-end)_
- **AC-12** Given the mark comes and goes, then nothing in the dialog moves. _(end-to-end)_

**Loading and failing**

- **AC-13** Given the recording is loading, then one chart's place is kept, with a spinner and no value's name; given it fails, then there is one message and one "Try again", which asks for the
  recording once and shows every chart. _(web unit test)_
- **AC-14** Given the recording arrives, then the values above the charts and the first chart's drawing are where the values and the spinner's place were. _(end-to-end)_

**Look and access**

- **AC-15** Given either theme, then the four lines differ from each other, for colour-blind users too, and stand out from the dialog by at least 3:1. _(end-to-end, `expectColoursApart`)_
- **AC-16** Given an iPad in both orientations and an upright phone, then every chart is as wide as the values, nothing scrolls sideways, and the title and Close stay on screen with the dialog
  scrolled to the last chart. _(end-to-end)_
- **AC-17** A screen reader gets each chart's title and sentence, and nothing of the drawings or the readings. In English and Polish. _(web unit test)_
- **AC-18** In production: one ride agrees with Garmin Connect in its four values at a few moments (within what averaging a few seconds changes); a finger that starts on any of the four
  charts scrolls the dialog, and sliding it moves the mark in all without lagging. _(manual: needs a real recording and a real finger)_

## Out of scope

- The marked moment on the map: task 126. Recordings of the archive's activities: task 127.
- Average and normalised power, zones, lines for averages, zooming, and hiding a chart.
- Average power, cadence or speed among the values above the charts.
- Pace per 100 m for swimming: a swim shows km/h until the owner has one that matters.
- The fraction of the cadence (task 123, Q1): on foot the doubled number is always even in a short recording, and can be one step too few.

## Decisions

From the plan (2027-01-01): the three charts join the heart rate, each only when recorded, with one marked moment across all.

Found while reading the code, confirmed with the spec's approval:

- **No API change.** The recording already has the three values and the details the sport, so this is a small task and its plan is below.
- **The browser does the units**: the API keeps answering what was measured, in one unit for every sport, and a unit is a matter of the screen. The list of sports on foot is then
  in the browser as well as in the API (`OnFootSports`).
- **The marked moment is the nearest with a value in the chart touched**, as task 124 does, not the nearest of the recording. So the chart under the finger always reads a value.
- **The time is in every header**, as often only one or two charts are on screen.
- **Colours**: the heart rate stays red; power is indigo, cadence green and speed light blue (`--chart-square`, `--chart-diamond`, `--chart-triangle`). Worked out with the
  formulas of `e2e/colours.ts` for every set of three that exists: this one has the widest margins (19% above the limits; the other usable sets have 1 to 9%). Its contrast
  with the dialog is at least 3.05:1, over the 3:1 needed. No new colour is needed.

Found while building, for the owner to confirm with the build:

- **The dialog of an activity with a recording is as high as the screen allows, from the start.** It is centred, so growing from one chart's place to
  four moved the values up by 116 px on an upright iPad, against AC-14. The price is an empty space under few or no charts.
- **Standing (slower than 20:00 min/km) is left out of the median pace**, or a long stop would stretch the axis, and a run that only stood has no pace chart.
- **A handcycle and a velomobile count as bikes**, for the cadence in rpm.

The owner's answers, 2027-01-01, all as recommended:

- **Q1**: one low chart per value, one under another, as four units on one drawing can't be read. Rejected: one drawing with four lines; one with a switch of values (two can't be compared).
- **Q2**: every chart is 144 px high, also a heart rate that is alone (192 px before), so more of them are on screen together. Rejected: 192 px for all; 192 px for the heart rate only.
- **Q3**: zeros while coasting are kept, and nothing is smoothed beyond the API's averages, so the chart shows what was measured. Rejected: zeros as gaps (the API has already averaged them into its
  points); power smoothed over 30 seconds (sprints disappear).
- **Q4**: pace for runs, km/h for everything else, walks and hikes too. The pace's axis ends at 1.5 times the median pace, and anything slower runs along its bottom edge, so one stop doesn't flatten the
  run. Rejected: a stop as a gap (looks like a pause or a lost signal); a scale of speed with labels of pace (changes of pace are hard to see); km/h for runs.
- **Q5**: one chart's place is kept while the recording loads, and the others push the source line down, which gives up a part of task 124's AC-5. Rejected: a new field of the API that names the values;
  four places always (a hike's three charts would make it shrink).

## Open questions

None.

## Scope changes

To apply to `project-scope.md` when built:

- **Strava → Activities in the history**: the entry of task 124 becomes one about up to four charts: which values, their order, that one missing or 0 all along has none, the units by sport,
  the pace's axis, and the one marked moment.
- **Garmin → Recording**: "The activity's details draw its heart rate (task 124); the rest doesn't show yet" becomes "draw its heart rate, power, cadence and speed (tasks 124 and 125); the positions don't show
  yet".

## Plan

A small task (web only, no API or schema change), so the plan is here.

**Approach.** `ActivityRecording` keeps the request, the messages and the mark, and draws a list of charts instead of one. What differs between the values (title, colour, how to read it from a point,
axis, texts) becomes data, worked out by pure functions from the recording and the sport. The drawing stays ignorant of values. Rejected: a component per value, which would be the same component four
times.

**Changes**

- `features/activities/recording-values.ts` (new, pure): the sport's kind (bike, run, other on foot, other), and for each value with something to draw, its line, axis, colour, texts and sentence.
- `features/charts/recording-line.ts`: the axes from 0, and the pace's: in seconds per kilometre, in steps of 5, 10, 15 or 30 seconds or whole minutes, its slow end at most 1.5 times the median. A pace beyond it is drawn at the edge, while
  its moment keeps the true value for the header.
- `features/charts/recording-line-chart/`: an axis that can run downwards (`inverse`); a marked moment that may have no value in this chart; and room at the side for the widest label of all the charts
  (AC-11), as today each drawing starts where its own labels end.
- `features/activities/activity-recording/`: the loop over the charts, one `markedSeconds` bound to each, and a new input, the sport type, which the details dialog passes on. One `@defer` block around all of them.
- `features/activities/activity-format.ts`: watts, cadence, km/h and pace as texts. `en.json`, `pl.json`: the titles, units and sentences.
- `e2e/recordings.ts`: the made-up ride gets the other three values.
- Docs: `project-scope.md` (above), `features/charts/CLAUDE.md` and `features/history/CLAUDE.md`, `docs/design/README.md` (the chart it names is now up to four).

**Tests**

| Criterion            | Where                                                                                                  |
| -------------------- | ------------------------------------------------------------------------------------------------------ |
| AC-1 to AC-3         | `activity-recording.spec.ts`; the choice of values in `recording-values.spec.ts` (new)                 |
| AC-4, AC-5           | `recording-values.spec.ts`, `activity-format.spec.ts`                                                  |
| AC-6, AC-7           | `recording-line.spec.ts`; the pace's drawn path in `recording-line-chart.spec.ts`                      |
| AC-8                 | `recording-line-chart.spec.ts`, on the drawn path                                                      |
| AC-9, AC-10          | `activity-recording.spec.ts`; the mark without a value in `recording-line-chart.spec.ts`               |
| AC-11, AC-12, AC-14  | `e2e/activity-recording.spec.ts`                                                                       |
| AC-13, AC-17         | `activity-recording.spec.ts`                                                                           |
| AC-15, AC-16         | `e2e/activity-recording.spec.ts`, with screenshots in both themes and on a phone, looked at            |
| AC-18                | by hand, after the deploy                                                                              |

Two tests of task 124 change, as this spec changes what they check: the title "Heart rate" while loading (AC-13), and the source staying in place when the recording arrives (AC-14).

**Order of work**, each step starting with its tests, seen failing, and ending with every web check passing:

1. The texts of the values (AC-4, AC-5).
2. The axes from 0 and the pace's (AC-6, AC-7).
3. The drawing: the axis downwards, the mark without a value, the shared side room (part of AC-7 and AC-8). The side room is tried first, in WebKit: it is the one thing here that depends on how
   ECharts lays out its labels.
4. `recording-values.ts`, then the list of charts and the shared moment (AC-1 to AC-3, AC-9, AC-10, AC-13, AC-17).
5. The end-to-end tests (AC-11, AC-12, AC-14 to AC-16).
6. The scope and the notes, then every web check and `npm run e2e`.

**Deploy and risks.** Nothing to migrate or configure, and a rollback needs nothing.

- **Speed of the mark**: a slide now moves four lines instead of one. One took under 1 ms on a Mac (task 124), so four should keep up with a finger; the iPad decides (AC-18).
- **Drawing four charts at once** is about 4,000 points, drawn when the recording arrives. If it can be felt on the iPad, the charts out of view can wait until they are scrolled to.
- **More of the dialog is chart**, so almost every scroll now starts on one. If Safari takes a scroll for a slide, it is far more noticeable than in task 124.
- The session screen doesn't change, so `/ipad-check` isn't due.
