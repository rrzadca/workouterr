---
task: 93
status: approved
---

# 93. Trends on the FTP, yearly distance and weight charts

## Why

The FTP, the yearly distance and the weight go up and down from point to point, so it is hard to see which way they go over
the whole chart. A dashed straight line, the trend, shows it (plan, task 93). It says nothing about the future.

## Today

- **FTP chart** (Measures page): one line in W/kg, a point per date with a result and a weighing of the same date. Results
  without a W/kg are in the API's answer but not drawn. Periods: All (at first) and 1 year.
- **Changes over time** (Measures page): the weight and four measures, each in % since its own first value in the period. The
  weight's point is a week's average, drawn at the Saturday, so the current week's can lie ahead of today. Periods: 3 months
  (at first) and 1 year.
- **Bike distance by year** (Progress page): a grey bar per calendar year from the first ride's to the current one, 0 km for a
  year without a ride. No period.
- **The API**: `GET /api/body/ftp/chart`, `/api/body/chart` and `/api/progress/distances/bike/years` answer the points
  alone. All values are worked out in C#, never stored.
- **The shared card** (`ChartCard`, `LinesChart`): the same lines are the drawing, the legend, the box and the screen
  readers' table, and the axes are worked out from their points. The other Progress charts use it too. A dashed line means
  "form" on the fitness chart, and nothing on any other.
- **A demo** has twelve weeks of weights and four FTP results, each with a weighing, but rides in one or two calendar years.

## Behaviour

**The line**

- The FTP chart, the weight on "Changes over time" and "Bike distance by year" each get a trend: the straight line that fits
  the points shown best (least squares). Every point counts the same, wherever it is in time, and the days between the points count.
- It runs from the first point it counts to the last, not further. It needn't go through any point, nor start at 0%.
- It needs three points. With fewer, the chart looks exactly as today.
- **FTP**: the results drawn in the period; one without a W/kg doesn't count.
- **Weight**: the weekly averages in the period, the current week's too. The line is on the chart's own scale, % since the
  first week. The four measures have no trend.
- **Bike distance by year**: whole years only, those with 0 km included. The current year has its bar, but doesn't count; the
  line goes from the middle of the first bar to the middle of the last whole year's. Where it would go below 0 km it ends at 0.
- Another period, or an entry added or deleted, gives a new trend with the new points.

**The look**

- Straight, dashed, 2 pixels wide, without markers, in the colour of its line; over the bars in a grey that
  stands out from them, darker in the light theme and lighter in the dark one.
- The axes have room for the whole trend, also when an end is above or below every point.
- The legend has one more row, last, with a dashed piece of the line: "Trend" ("Trend"), and "Weight trend" ("Trend wagi") on
  "Changes over time". Without a trend there is no row.
- The box doesn't have it, and a tap or a hover finds the same dates as today.

**Screen readers**

- One sentence before the table: "Trend: from 3.02 W/kg to 3.21 W/kg." ("Trend: od 3,02 W/kg do 3,21 W/kg."), in kg for the
  weight and km for the years. The table has the real points alone.

**For clients**

- Each of the three answers has a new optional field with the two ends of its trend, or null without one. Everything else in
  them stays. The app with an older API, which doesn't send it, shows the charts without a trend.

### Worked examples

Seen on Friday, December 25, 2026. Days and years are counted from the first point.

**FTP**, three tests at 80 kg:

| Date              | Days | Watts | W/kg |
| ----------------- | ---: | ----: | ---: |
| January 1, 2026   |    0 |   240 | 3.00 |
| January 11, 2026  |   10 |   248 | 3.10 |
| February 10, 2026 |   40 |   256 | 3.20 |

Means: day 16.667, 3.10 W/kg. Slope: 4 / 866.667 = 0.004615 a day. The trend goes from 3.10 − 16.667 × 0.004615 = **3.02** to
3.10 + 23.333 × 0.004615 = **3.21**. With the points evenly apart it would be 3.00 to 3.20, so the distances in time matter.

**Weight**, with no weighing in the week of December 14–20:

| Week's Saturday   | Days | Average | Change |
| ----------------- | ---: | ------: | -----: |
| December 5, 2026  |    0 | 83.0 kg |   0.0% |
| December 12, 2026 |    7 | 82.4 kg |  -0.7% |
| December 26, 2026 |   21 | 81.6 kg |  -1.7% |

The trend goes from 82.943 kg, shown as **82.9 kg** and **-0.1%**, to 81.571 kg, **81.6 kg** and **-1.7%**.

**Bike distance by year**:

| Year | 2022  | 2023  | 2024  | 2025  | 2026, so far |
| ---- | ----: | ----: | ----: | ----: | -----------: |
| km   | 1,000 | 1,900 | 1,600 | 2,300 |          400 |

The trend goes from **1,160 km** in 2022 to **2,240 km** in 2025, up 360 km a year. With 2026 counted it would fall by 80 km a
year. For 900, 0 and 0 km it goes from 750 km to −150 km, so it ends at 0 between the second and the third bar. For 0, 900 and
900 km it goes from 150 km to 1,050 km, above every bar.

## Acceptance criteria

**The rule** (hand-computed cases)

- **AC-1** Given points that rise, fall, or are all equal, then the trend's ends are the least squares line's at the first and
  the last point; for equal ones both ends have that value. _(domain case)_
- **AC-2** Given the worked example's FTP results at uneven distances in time, then the ends are 3.02 and 3.21. _(domain case)_
- **AC-3** Given none, one or two points, then there is no trend; given three, there is one. _(domain case)_
- **AC-4** Given an end halfway between two shown decimals, then it is rounded once, from the exact line, away from zero.
  _(domain case)_
- **AC-5** Given FTP results of which some have no weighing on their date, then those don't count, neither for the line nor for
  the three points it needs. _(domain case)_
- **AC-6** Given the worked example's weights, then the ends are 82.9 kg and -0.1%, and 81.6 kg and -1.7%, the current week's
  Saturday included. _(domain case)_
- **AC-7** Given the worked example's years, then the trend ends in 2025; given two whole years and the current one, then there
  is none; given a year without a ride between others, then it counts with 0. _(domain case)_
- **AC-8** Given 900, 0 and 0 km, then the ends are 750 and -150 km. _(domain case)_

**The API**

- **AC-9** Given enough points, then each of the three answers has its trend; given too few, or nothing at all, then a null.
  _(API test)_
- **AC-10** Given a period, then the FTP's and the weight's trends come from its points alone. _(API test)_
- **AC-11** Given another user's entries and rides, then they change no trend; without a login, a 401. _(API test)_
- **AC-12** Given the clients of today, then nothing they read changes. _(the existing API tests with unchanged expectations,
  and the OpenAPI diff: optional fields added only)_

**The charts**

- **AC-13** Given a trend, then it is drawn as a straight dashed line without markers between its two ends, over the lines or
  the bars; the lines keep their curves. _(web unit test on the drawn path)_
- **AC-14** Given a trend with an end above or below every point, then the axis has it, for each of the three scales. On the km
  axis, which starts at 0, a trend that goes below is cut there. _(web unit test)_
- **AC-15** Given a trend, then the legend has its row last, with the dashed piece; given a null, or an answer without the
  field, then there is no row, no line and no sentence, and the axes are as before. _(web unit test, on each of the three cards)_
- **AC-16** Given a trend, then the box and the table don't have it, and a tap finds only the dates of points. _(web unit test)_
- **AC-17** Given a trend, then the sentence for screen readers has both ends in the chart's unit and the app's language, and 0
  km for an end below 0. _(web unit test)_
- **AC-18** Given the charts without a trend (fitness, volume, the two distance charts), then they look as before. _(their existing
  web unit tests, with unchanged expectations)_

**Whole flow**

- **AC-19** Given weights, FTP results and rides over enough weeks, dates and years, then the user sees the trend on each of the
  three charts, and it goes when a deletion leaves two points: in English and the light theme, and in Polish and the dark one,
  on an iPad-sized and a phone-sized viewport, without sideways scroll. _(end-to-end)_
- **AC-20** Given a new demo, then the FTP and the weight have a trend. _(end-to-end)_
- **AC-21** The dashes can be told from the line of the same colour, and from the bars, in both themes. _(manual check in the
  browser during the build, with screenshots: no test can judge it)_

## Out of scope

- A forecast, a goal, or a verdict such as "improving".
- A trend for the measures, the volume, the distances by week or month, or the fitness chart.
- Hiding the trend, or a setting for it.
- Longer demo data, so a demo has no yearly trend.
- The export and the legal texts: nothing new is stored.

## Decisions

From the plan (2026-12-25): a dashed straight line on these three charts, worked out in the API, test-first, and sent as new
optional fields.

Found while reading the code (2026-12-25), with no choice left:

- The weight's trend is fitted to the averages in kg, as shown, and then turned into %. Fitting the rounded % would add their
  rounding errors; without rounding, both give the same line.
- The current week counts, unlike the current year: its average isn't a total that still has to grow.
- The years count as equal steps, though a leap year is a day longer: nobody could see the difference on the drawing.
- The trend can't be one more ordinary line on the card, as each of those is in the box, in the table and among the dates a tap
  finds, and is smoothed.

From the owner's answers (2026-12-25), each the recommendation:

- Q1: the straight line that fits best, by least squares, spaced by real time. Accepted: one very odd point pulls it. Rejected:
  a moving average (a curve, and a few FTP tests are too few for one); a line from the first point to the last (ignores
  everything between).
- Q2: three points. Accepted: three close in time can give a steep line. Rejected: five or more (the FTP would wait a year).
- Q3: every year but the current one, which isn't over. A low first year stays in: that is what the user rode, and it won't
  change. Rejected: all years; leaving out the first too.
- Q4: the weight alone. Rejected: the four measures too (up to ten lines, unreadable on a phone).
- Q5: it follows the picked period, so it can be checked against the points shown. Accepted: another period can show another
  direction. Rejected: always the whole history.
- Q6: it ends at the last point it counts. Rejected: a forecast (it would look like a promise).
- Q7: the colour of its own line, but over the bars another grey, a new `--chart-*` token (darker in the light theme and, since the
  plan's Q1, lighter in the dark one, where the bars are already dark): the bars' own grey,
  as the plan had it, can't be seen on them. Accepted: where the weight's thick line lies on its trend, the dashes merge with
  it. Rejected: one neutral grey on all three charts.
- Q8: the legend says "Trend", and "Weight trend" on "Changes over time", where "Trend" alone doesn't say whose; only when there
  is a trend. Accepted: the row comes and goes with the period, which on a phone can move what is below by a line. Rejected:
  a row that is always there; "Trend" on all three, as the plan had it.
- Q9: nothing in the box; for screen readers one sentence with both ends. Rejected: the change per month or year, as the plan had
  it (a few tests in two months stretched to a year are a forecast); nothing at all.
- Q10: a yearly trend below 0 km is cut where it reaches 0, so it keeps its slope; the API sends the end below 0. Rejected:
  moving the end up to 0 (no longer the best line); an axis below 0.

## Open questions

None.

## Scope changes

Applied to `project-scope.md` when built.

- **Progress**, a new entry before the charts, "Trend": what it is, the three charts that have it, the three points, from the
  first counted point to the last, the look, the legend, and that the box doesn't have it. The other entries refer to it.
- **Progress → Distance charts → "Bike distance by year"**: whole years only, those without a ride included; cut at 0 km.
- **Body measures → Changes over time**: the weight's trend, in % since the first week, the current week included; none for the
  measures; the sentence for screen readers. "Always of all five lines" gets its exception, the trend's row.
- **Body measures → FTP chart**: its trend, from the results with a W/kg in the period.
- `docs/design/README.md`: the trend joins what isn't in the mockups. Feature notes: `api/CLAUDE.md` (the domain's `Charts/`,
  Progress, Body measures), `web/CLAUDE.md` (Progress), `features/charts/CLAUDE.md` and `features/measures/CLAUDE.md`.
