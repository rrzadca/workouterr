---
task: 76
status: approved
---

# 76. Chart and measures improvements

## Why

The owner's first look at the charts of tasks 71 to 75 (2026-12-23) gave five remarks. Four are here: the volume chart's
box says how many kg were moved, not what was lifted; the bike chart never says how far all rides went together; the
records card isn't wanted; and the weight's tile looks unlike the measures' tiles beside it. The fifth, the missing
gravel, road and MTB rides, is about the stored activities, not the drawing: task 77. Settling the spec, the owner also
dropped the period "All" from every chart.

## Today

- **The volume chart's box**: per exercise, its volume ("1440 kg"), the change in % and an earlier date. The API sends a
  point's date, volume and change, not its sets.
- **The bike chart**: a line per kind of ride; a point is a week for 3 months and a month for 1 year and All. Nothing
  adds the kinds up. The browser can't: the API's km are already rounded.
- **The periods**, on all four charts: 3 months, 1 year and All. On December 23, 2026, 1 year starts on December 1, 2025
  on the distance charts and on Monday, December 22, 2025 on the volume and Measures charts.
- **"Personal records"**: the last card on the Progress page, and the only user of `GET /api/progress/records`.
- **The Latest card** (Measures): the weight's tile is pink, with a larger number: "This week", the week's average, the
  number of entries and the difference from the week before. The four measures' tiles are grey: a name, the last value,
  its date. In landscape the weight has a column of its own; in portrait and on a phone it has a row.

## Behaviour

**The periods**

- Every chart (volume, both distance charts, Measures) offers 3 months and 1 year, and opens on 3 months. "All" is gone.
- 1 year is as today: seen in December 2026, it runs from December 2025 to December 2026.
- What is older than a year shows on no chart. It stays stored, in the history and in the export. A kind of ride last done
  before that keeps its name in the legend, without a line.

**The volume chart's box**

- Each row has the exercise's heaviest weight that day and the number of sets done with it, "60 kg × 3 sets", in place of
  the volume. The change in % and the earlier date stay. The table for screen readers says the same.
- Only logged sets with at least 1 rep count. Two sessions on one date are taken together, as for the volume.
- The lines and the axis still show the change in volume.

**The bike chart**

- Behind the lines stands a bar for each point: the distance of all kinds of ride on the chart together. Under 1 year
  a bar is a month; under 3 months, a week.
- The total is added up from exact metres, then rounded as the lines are, so it can differ by 0.1 km from the sum of the
  km shown.
- The bars are a neutral colour, apart from every line in both themes. The legend and the box start with "All rides"
  ("Wszystkie jazdy"), and the table for screen readers has the totals too.
- The first and the last bar are drawn whole. The axis reaches above the highest bar.
- "Walking and running distances" stays as it is.

**The Progress page**

- "Personal records" is gone. The page has the volume chart and the two distance charts.

**The Latest card**

- Five tiles of one look: the weight first, then the measures. Same background, same size of number, three lines: name,
  value, date.
- The weight's tile: "Weight", the week's average, and the week it is from ("This week", or its dates).
- iPad: all five in one row. Phone: the weight over the whole width, the measures two by two under it.
- A tap opens the same lists as today. A kind without entries has today's sentence in place of its tiles.

### Worked example

Back squat on one day: 60 kg × 8, 60 kg × 8, 60 kg × 0 (a failed attempt), 50 kg × 10. The volume is 1460 kg, and the
row says "60 kg × 2 sets".

Rides in one month: 10,040 m as a ride and 10,040 m as a virtual ride. Each line is at 10 km, and the bar at 20.1 km.

## Acceptance criteria

**The API**

- **AC-1** Given a day with several weights, a failed attempt and a set not logged, then the point has the heaviest
  weight done and its number of sets: the worked example. _(domain case)_
- **AC-2** Given an exercise twice in one session, or two sessions on one date, then their sets are counted together.
  _(domain case)_
- **AC-3** Given several kinds of ride in one week or month, then the total is added up from exact metres and rounded
  once, and is 0 for an empty one: the worked example. _(domain case)_
- **AC-4** Given the bike chart in each period, then its totals have the same dates as its lines; without any distance in
  the period there are none; walks, runs and other users' rides never count. _(API test)_
- **AC-5** The contract is only added to: the volume and the records are still answered. _(API tests unchanged, OpenAPI
  check)_

**The page**

- **AC-15** Given any of the four charts, then its switch has 3 months and 1 year only; the API still answers `ALL`. _(web
  unit test, API tests unchanged)_
- **AC-6** Given a tap on the volume chart, then each row has weight × sets and the change, and no volume, with the right
  plural in both languages; the table has the same. _(web unit test)_
- **AC-7** Given rides, then the bike chart has the bars, and "All rides" in the legend, the box and the table; the
  walking and running chart has none of them. _(web unit test)_
- **AC-8** Given the highest total, then the axis ends above it; the first and last bars are whole. _(web unit test)_
- **AC-9** The Progress page has no records card and doesn't ask for the records. _(web unit test)_
- **AC-10** Given a weight and measures, then the five tiles have the same look and the same three lines, the weight with
  its week. _(web unit test)_
- **AC-11** Given a tap on any tile, or a kind without entries, then the card does as today. _(web unit test)_
- **AC-12** Given the demo, then both pages show all of this in English and the light theme, and in Polish and the dark
  one, on an iPad-sized and a phone-sized viewport, with each box whole inside its card, at its largest too. _(end-to-end)_
- **AC-13** The first load stays within its budget, and one file still imports ECharts. _(the build)_
- **AC-14** The bars don't hide the lines, in either theme. _(manual check: judged by eye)_

## Out of scope

- Gravel, road and MTB rides on their own lines: task 77. The bars already count them, as they are stored as rides.
- A total on the walking and running chart.
- Removing `GET /api/progress/records`, the records' rules or the period `ALL` from the API: an open tab of the old version
  still asks for them.
- What the volume chart's lines measure.

## Decisions

- 2026-12-23 (the owner): weight × sets in place of the volume in the box; the records card goes; the weight's tile looks
  like the measures'; bars with the total distance of all rides.
- 2026-12-23, Q1: "60 kg × 3 sets", as "60 kg × 3" means 3 reps everywhere else. Accepted: the reps don't show, so on a rep
  ladder the change moves while the row stays the same. Rejected: sets × reps × weight (needs a rule for sets with
  different reps).
- 2026-12-23, Q2: a day with several weights shows the heaviest and its sets. Rejected: every weight (too wide for a phone,
  or too tall with six exercises).
- 2026-12-23, Q3: a bar is a week under 3 months and a month under 1 year, like the points in front of it. Rejected: months
  in every period (about four times as high as the weekly lines); a separate chart.
- 2026-12-23, Q4: the weight's tile has the week's average. Accepted: the number of entries and the difference from the
  week before show nowhere. Rejected: the last weighing (it swings with water and meals); a taller tile.
- 2026-12-23 (the owner): "All" goes from every chart, for a year back from today ("from Dec 2025 to Dec 2026"). The period
  1 year already is that, so it stays as it is and nothing replaces "All".

## Open questions

None.

## Scope changes

Applied when built.

**`project-scope.md`**

- **Progress** and **Body measures → Changes over time**: the periods are 3 months and 1 year; "All" goes.
- **Progress → Volume chart**: the box has the heaviest weight and its sets, not the volume. **Distance charts**: the bars
  of all rides. **Personal records**: no longer on the page; the API still answers them.
- **Body measures**: the Latest card's five equal tiles, without the number of entries and the difference.

**`docs/design/README.md`**: the "Personal records" list no longer stays (Differences). Feature notes: `web/CLAUDE.md` and
`api/CLAUDE.md` (Progress), the Charts and Measures `CLAUDE.md` files.
