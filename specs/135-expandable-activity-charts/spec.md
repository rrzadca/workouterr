---
task: 135
status: approved
---

# 135. Expandable activity charts with averages

## Why

Under a map of 500 px, four charts make an activity's details long to scroll, and none of them says what its average was. The owner asked on 2027-01-02 for charts that collapse to their header, and for
each chart's average in that header.

## Today

- **The charts.** An activity with a recording has up to four under its values: heart rate, power, cadence, and speed (pace for a run). Each is a header line of 24 px (the name, and at the right the
  reading at the marked moment, `1:02:15 · 142 bpm`) over a drawing of 144 px. All are always drawn. With positions, a map stands above them.
- **While the recording loads**, the place of one chart is kept (176 px) with a spinner, so the values above don't move. Whether there is a map is known only once it has loaded.
- **The browser can't work out a true average.** The API answers about 1,000 points, each already the average of a few seconds, zeros included. Every sample is stored, but not sent.
- **The details have an average heart rate** from Strava or Garmin, when the source gave one. They have no average power, cadence or speed, but the distance and the moving time.
- **The stored samples** have their time in whole seconds and aren't always a second apart. A missing value is null; a real 0 is 0, except for the heart rate, where a 0 is stored as missing. The times the
  timer stood still are stored beside them.

## Behaviour

**Collapsing**

- Each chart's header has an arrow at the right, 44 px, which collapses the chart to its header or expands it again. Each works alone; any number can be open.
- With a map, only the first chart there is starts expanded (the heart rate, or the next one the recording has). Without a map all do. A map whose code or tiles fail to load changes nothing.
- Each opened activity starts that way again: what was collapsed isn't remembered. A change of the language or the theme, or turning the iPad, keeps the charts as they are.
- A chart expanded later is drawn at its full width, lined up with the others, with the marked moment already on it.
- Collapsing a chart doesn't take the mark away, not even from the chart it was made on.

**The average**

- Right after the name, collapsed or not: `Heart rate: avg 140 bpm`, `Tętno: śr. 140 ud./min`. In the units of the chart's readings: both legs' steps on foot, min/km for a run, km/h for the rest.
- A chart without an average (an API from before this task, or a value it can't be made for) has only its name, as today.

What each one is:

| Chart      | Its average                                                                                                     |
| ---------- | --------------------------------------------------------------------------------------------------------------- |
| Heart rate | the source's, as among the values above; without one, the recording's                                           |
| Power      | the recording's, zeros left out                                                                                 |
| Cadence    | the recording's, zeros left out                                                                                 |
| Speed      | the activity's distance over its moving time; none when either is missing or 0                                  |
| Pace       | the same, as time per kilometre                                                                                 |

"The recording's" means over the recorded time: pauses, missing values and zeros don't count, and a sample counts for as long as it lasted. So the power's is the average while
pedalling, higher than Garmin's or Strava's for a ride with coasting. The drawings keep their zeros.

**The header**

- Its height never changes: not when the mark comes and goes, and not when the chart collapses or expands.
- On a wide dialog the name, the average and the reading are on one line. On a phone the reading has a line of its own under the name, whose place is always kept.
- The place kept while the recording loads is as high as the new header and a drawing, so the first chart comes exactly there.

**Screen readers** get the header with the average, a button that says which chart it is for and whether it is expanded, and the chart's sentence, which stays when the chart is collapsed.

## Acceptance criteria

**The averages**

- **AC-1** Given samples a second apart, then each average is the plain mean of the values; given zeros, then they count in neither the power nor the cadence. _(domain case)_
- **AC-2** Given samples with a missing value, then their time counts in no average of that value; given no sample with a value, or only zeros, then there is no average. _(domain case)_
- **AC-3** Given a pause, then neither its time nor a sample within it counts; given a sample alone between two pauses, then it does count. _(domain case)_
- **AC-4** Given samples that aren't a second apart, then each counts for the time until the next one. _(domain case)_
- **AC-5** Given an activity with a recording of more samples than points, then the answer has the averages of every stored sample, not of its points. _(API test)_
- **AC-6** Given an average heart rate from the source, then that one is answered; given none, or 0, then the recording's. _(API test)_
- **AC-7** Given a distance and a moving time, then the average speed is one over the other, whatever speeds were recorded; given either missing or 0, then there is none. _(API test)_
- **AC-8** Given a recording without power, then its average is null and the others are there. In the OpenAPI document the new fields are optional and nothing else changes. _(API test; the document's diff read)_

**The header**

- **AC-9** Given the averages, then each header has its own after the name, in the unit of its sport: bike, run, walk and any other. In English and Polish. _(web unit test)_
- **AC-10** Given a cadence on foot, then its average is both legs'; given a run, then its speed reads as pace, rounded to whole seconds and never `4:60`. _(web unit test)_
- **AC-11** Given an answer without the averages, or without one of them, then that header has only the name, and the chart works as before. _(web unit test)_
- **AC-12** Given an average heart rate among the values above, then the chart's header reads the same number. _(web unit test)_

**Collapsing**

- **AC-13** Given a recording with a track, then only its first chart is expanded, also when that isn't the heart rate and when the map can't be loaded; given none, or a virtual ride, then all are. _(web unit test)_
- **AC-14** Given an expanded chart, when its arrow is tapped, then its drawing goes and its header, average and sentence stay; tapped again, the drawing is back. The other charts don't change. _(web unit test)_
- **AC-15** Given a marked moment, then a collapsed chart's header reads its time and value too; when a chart is expanded, then the mark is on it. _(web unit test)_
- **AC-16** Given charts collapsed or expanded by the user, when the activity is closed and opened again, then they are as in AC-13; when the language changes, then they stay as they were. _(web unit test)_
- **AC-17** The arrow's name says which chart it is for, in both languages, and it tells whether that chart is expanded. _(web unit test)_

**On the screen**

- **AC-18** Given an activity with a map, when it opens, then one chart is drawn; when another is expanded and a moment is marked, then both drawings start and end at the same place from side to side, and the line
  is at the same one in both. _(end-to-end)_
- **AC-19** Given the recording arrives, then the values above and the first drawing are where the values and the spinner's place were; given the mark comes and goes, then nothing moves. On an iPad and on a
  phone. _(end-to-end)_
- **AC-20** Given an iPad in both orientations and a phone, in Polish with a moment marked, then no name, average or reading is cut off or over another, every arrow is 44 px, and nothing scrolls sideways. _(end-to-end)_
- **AC-21** In production: one ride's average cadence agrees with Garmin Connect's to about 1 rpm, or the difference is explained; its average power is at least Garmin's, as Garmin counts the zeros. _(manual: needs a
  real recording)_

## Out of scope

- A line at the average on the drawing, and its toggle: task 136. The header here leaves it room at the right, beside the arrow.
- The averages among the values above the charts, in the lists, or in the export; normalised power; the highest values.
- Collapsing the map, and remembering which charts were open.
- Storing the averages. They are worked out when the recording is read, which reads every sample anyway; so there is no migration, and recordings stored earlier have theirs at once.

## Decisions

From the plan (2027-01-02): each chart collapses to its header; with a map only the first is open at first, else all; the average is right after the name, collapsed or not.

The owner's answers, 2027-01-02, all as recommended but Q2:

- **Q1: the API works out the averages**, from every stored sample, in new optional fields of the recording's answer, which hold the final choice for all four; the browser only adds the units. Rejected: the browser, whose
  points already have zeros mixed in and each stand for a different number of samples.
- **Q2: zeros count in no average**, neither the power's nor the cadence's: one rule for both, the average while pedalling. The price: a ride with coasting reads a higher power than in Garmin and Strava. Rejected: zeros
  in the power only (recommended, as Garmin does); zeros in both.
- **Q3: the speed's and the pace's are the distance over the moving time**, which agrees with the values above the charts; none when either is missing. Rejected: the mean of the speeds (includes standing without a
  pause); the mean of the paces (endless where the run stood).
- **Q4: the source's heart rate**, else the recording's, so two different averages are never on one screen. Rejected: always the recording's.
- **Q5: a sample counts until the next one** in the same stretch, the last one for one second, with no limit. With a sample a second it is the plain mean. The weak spot: a device that writes nothing for minutes, without a
  pause, makes its last value count for all of them; a limit can be added when a real recording needs it. Rejected: a limit now; every sample the same (restless moments count too much).
- **Q6: a collapsed chart gives its reading at the marked moment**, so one open chart is enough to read all four values. Rejected: only the average.
- **Q7: on a phone the reading has a second line, whose place is always kept**, by the width of the dialog, not of the screen. Measured in the app's fonts: 320 px inside a phone's dialog, against up to 195 for the name with its
  average, 202 for the reading and 44 for the arrow. Two lines are 37 px, so they fit in the arrow's height. Rejected: the reading in the average's place; the reading without its time.
- **Q8: only the arrow is tapped, and there is no frame**, so the drawings keep the full width and task 136's toggle fits beside the arrow. Rejected: the whole header as a button, which can't hold a toggle; radinf-ui's
  expandable card, whose padding takes about 34 px of each drawing.

Found while writing this spec (2027-01-02), confirmed with the approval:

- **The arrow needs a higher header.** It is 44 px high, as every control, so the header grows from 24 to 44 px and each open chart by 20. Four open charts are 80 px longer than today; with a map, three collapsed
  ones save far more (each about 150 px).
- **An average pace slower than 20:00 min/km is shown.** A single moment that slow reads "–", as it is standing; the average is of the whole run and agrees with its distance and moving time.
- **Nothing is remembered**, as with the cards in Settings (task 134).

## Open questions

None: the owner settled the eight on 2027-01-02 (Decisions).

## Scope changes

To apply to `project-scope.md` when built:

- **Strava → Activities in the history**, the charts: add "Each can be collapsed to its header and expanded again (task 135, 2027-01-02). With a map only the first starts expanded, without one all do, on every opening; what was open
  isn't remembered", and "Its header has the average after the name, collapsed or not: the heart rate's is the source's, else the recording's; the power's and the cadence's leave zeros out; the speed's and the
  pace's are the distance over the moving time". At the marked moment: "collapsed charts give their value too".
- **Garmin → Recording**, at "The API answers it thinned out": add "with the averages of every sample: over the recorded time, without pauses, missing values and zeros, each sample counting until the next one (task 135)".
