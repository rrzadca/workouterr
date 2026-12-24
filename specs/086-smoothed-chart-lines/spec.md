---
task: 86
status: approved
---

# 86. Smoothed lines on every chart

## Why

The charts join their points with straight segments, which makes a line of many points look jagged. Smooth curves are
easier on the eye and show the direction better (2026-12-24, the plan task). The curve must not invent anything: no peak
or dip that wasn't measured.

## Today

- **One drawing for every chart**: `LinesChart` (`features/charts/lines-chart/lines-chart.ts`) draws "Changes over time"
  and "FTP" on Measures, and "Volume", "Bike distances" and "Walking and running distances" on Progress.
- **The lines** are ECharts line series without `smooth`, so straight between the points. Each has a marker on every
  point, and isn't clipped (`clip: false`), so the markers at the edges are whole.
- **The bars** (all rides together) are a bar series behind the bike chart's lines.
- **The box, the vertical line and the screen readers' table** use the points, never the line between them.

### What ECharts' smoothing does

Read in the source of the installed version (6.1.0, `chart/line/poly.js`) and measured on 2026-12-24, on ECharts' own
drawings:

- By default it keeps both control points of each curve between the two values the curve joins. So the curve never goes
  above or below them, and never turns back.
- Measured on about 74,000 curves of 4,500 random lines with uneven dates and many zeros, at strengths 0.3, 0.5 and 1: no
  curve left the range of its two points, or turned back.
- `smoothMonotone: 'x'` doesn't leave it either, but makes the line level at every point, so a steady rise looks like
  stairs.
- A line of two points stays straight, and one point stays a marker.

## Behaviour

- On all five charts, in both periods and both themes, a line of three or more points is a smooth curve through its points.
- Every curve passes through its markers, which stay on the real values.
- Between two points the line stays between their values: a week of 0 km never dips below 0, and the highest point of a
  line is always a marker.
- A line of two points is straight and one point is a marker, as before.
- The bars, colours, widths, markers, axes, legend, box and table don't change.
- There is no setting for it.

## Acceptance criteria

- **AC-1** Given a chart with several lines, then every one of them is drawn with a smoothing of 0.5, and one of three or more
  points is drawn as curves. _(web unit test)_
- **AC-2** Given a line with unevenly spaced dates, steep changes and weeks of 0, then every drawn curve starts and ends
  at a point's place, and never goes above or below the two points it joins. _(web unit test, on the drawn SVG path)_
- **AC-3** Given a line of two points, then it is drawn straight; given one point, then only its marker is drawn. _(web unit
  test)_
- **AC-4** Given the bike chart, then its bars are drawn as before. _(web unit test: the bar series has no smoothing; and
  the existing tests of the bars)_
- **AC-5** Given a tap or a hover, then the box and the marked date are as before. _(the existing web unit and end-to-end
  tests)_
- **AC-6** Given the owner's own data, when each of the five charts is looked at in both themes, then the curves look right.
  _(manual check: whether it looks good is the owner's to judge)_

## Out of scope

- Smoothing the values, such as a moving average: only the line between the points changes.
- A switch per chart or per user.
- The dates' spacing, the axes and the size of the markers.

## Decisions

From the plan (2026-12-24):

- Every line of every chart is smoothed, by the one shared drawing. The markers stay on the real values, and the bars
  stay bars.

Following from what was measured, with no choice left:

- `smoothMonotone` isn't set. It is meant to prevent overshooting, which the default already does, and it draws stairs.
- `clip: false` stays: no curve leaves the range of its points, so none can leave the chart.

From the owner's answer (2026-12-24):

- Q1: the strength is 0.5, ECharts' own default, for the rounder line. Accepted: next to a steep change the line runs almost
  straight up or down, and a peak between two weeks of 0 km looks wider than it is. Rejected: 0.3, closer to the straight
  lines.

## Open questions

None.

## Scope changes

Applied to `project-scope.md` when built:

- Body measures → Changes over time, add: The lines are smooth curves through the points, on every chart of the app (task
  86, 2026-12-24). A curve never goes above or below the two points it joins, so it shows no value that wasn't
  measured; the bars of all rides stay bars.
- Progress → Volume chart and Distance charts, and Body measures → FTP chart: nothing of their own, as the rule above names
  every chart.

## Plan

A small task: one file of the web app, with no change to the API, its contract or the database.

**Approach.** Set `smooth` on the line series in `LinesChart.option()`. ECharts does the rest. The tests read the drawn SVG
path and not only the option, so an update of ECharts that starts to overshoot fails them.

**Changes** (under `web/projects/workouterr/src/app/features/charts/`)

- `lines-chart/lines-chart.ts`: a constant for the strength, 0.5, with a comment on why `smoothMonotone` isn't needed, and
  `smooth` on the line series. The bars and the series of the vertical line don't get it.
- `lines-chart/lines-chart.spec.ts`: AC-1 to AC-4, with a helper that reads the curves of a drawn path.
- `CLAUDE.md`: a note on the smoothing.
- `project-scope.md`: the scope change above.

**Order of work**, each step ending green: 1. the tests of AC-1 and AC-2, which fail as the lines are straight, and those of
AC-3 and AC-4, which guard what stays; 2. the constant and the option; 3. the scope and the note; 4. `npm run lint`,
`npm run build`, `npm test -- --watch=false` and `npm run e2e`; 5. the owner looks at the charts (AC-6).

**Deploy and risks**: no migration or configuration, any day.

- No new part of ECharts is imported, so the download doesn't grow.
- The session screen isn't touched, so `/ipad-check` isn't due.
