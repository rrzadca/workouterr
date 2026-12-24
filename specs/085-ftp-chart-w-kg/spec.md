---
task: 85
status: approved
---

# 85. W/kg on the FTP chart's axis

## Why

W/kg is what makes two FTP results comparable when the body weight changed between them, and since task 83 it uses the
weight of the test's own day. The chart should therefore draw it, instead of the watts (2026-12-24, the plan task). This
replaces task 78's rule that the line and the axis stay in watts (`project-scope.md`, Body measures, FTP chart).

## Today

- **The chart** ("FTP", under "Changes over time") has one line in watts, a point for each date with a result. Its axis
  covers at least 40 W around the results, with labels such as "250 W". The subtitle says "in watts".
- **The box** at a tapped or hovered date, and the screen readers' table, have both values: "265 W · 3.23 W/kg". A result
  without a W/kg has only "240 W".
- **A result has no W/kg** when its date has no weighing. "Add FTP" has asked for the weight since task 83, so this is left to
  results from before it, those added by an older client, and those whose weighing an older client deleted.
- **The API** already answers each point's `wattsPerKilogram`, rounded to two decimals, or null
  (`GET /api/body/ftp/chart`).
- **The code**: `ftpScale` and `ftpAxis` in `chart-format.ts` give the height, the axis and its labels. `axisInSteps`, shared
  with the other charts, picks the smallest step of 1, 2, 5, 10, … that needs at most 6 steps. `FtpCard` passes every
  point to the shared `ChartCard`, which says "Nothing in this period." when there is none.

## Behaviour

- The line's height and the labels of the axis are in W/kg: "3.2 W/kg" in English, "3,2 W/kg" in Polish, always with one
  decimal.
- The axis doesn't start at 0. It covers at least 0.5 W/kg, ends on whole steps, and its smallest step is 0.1.
- The box and the screen readers' table keep both values, the watts first: "265 W · 3.23 W/kg".
- A result without a W/kg isn't on the chart: no marker, no box at its date, no row in the table. The line joins the
  results on either side of it, and the date axis starts and ends at results that are drawn. The result is still in the list
  behind the FTP tile, if it is one of the last five added.
- Adding that day's weight with "Add weight" brings the result onto the chart.
- When the period has results but none has a W/kg, the card says so and how to change it. A period without results still says
  "Nothing in this period."
- The subtitle says that the power is per kilogram of body weight.
- The tile on the Latest card, the periods, the colours and the other charts stay as they are.

### Worked example

| Date         | FTP   | Weight that day | On the chart |
| ------------ | ----- | --------------- | ------------ |
| Nov 10, 2025 | 240 W | none            | no           |
| Mar 7, 2026  | 240 W | 84.5 kg         | 2.84 W/kg    |
| Sep 12, 2026 | 265 W | 80 kg           | 3.31 W/kg    |

The line runs from March 7 to September 12. The results are 0.47 W/kg apart, so the range is widened to 0.5, and the axis
runs from 2.8 to 3.4 W/kg in steps of 0.1. In watts the FTP rose by 10%; in W/kg, by 17%.

## Acceptance criteria

- **AC-1** Given results with a W/kg, then each is drawn at the height of its W/kg, as the API rounds it. _(web unit test)_
- **AC-2** Given these W/kg, then the axis has exactly these ends and this step. _(web unit test)_

  | W/kg                   | From | To  | Step |
  | ---------------------- | ---- | --- | ---- |
  | 3.20, 3.22             | 2.9  | 3.5 | 0.1  |
  | 3.15                   | 2.9  | 3.4 | 0.1  |
  | 2.84, 3.31             | 2.8  | 3.4 | 0.1  |
  | 3.00, 3.50             | 3.0  | 3.5 | 0.1  |
  | 2.67, 2.80, 2.92, 3.15 | 2.6  | 3.2 | 0.1  |
  | 2.50, 4.00             | 2.5  | 4.0 | 0.5  |

- **AC-3** Given a label of the axis, then it is "3.2 W/kg" in English and "3,2 W/kg" in Polish; a whole value is "3.0 W/kg"
  and "3,0 W/kg". _(web unit test)_
- **AC-4** Given a drawn result, then the box and the table have "265 W · 3.23 W/kg", and "265 W · 3,23 W/kg" in Polish.
  _(web unit test)_
- **AC-5** Given results with and without a W/kg, then the drawing and the table have only those with one. _(web unit test)_
- **AC-6** Given a period whose results all lack a W/kg, then the card shows the message for it, and no drawing or table.
  Given a period without results, then it says "Nothing in this period." _(web unit test)_
- **AC-7** Given the message of AC-6, when the page's entries change and the result now has a W/kg, then it is drawn. _(web
  unit test)_
- **AC-8** Given the other charts, then their axes and labels are unchanged. _(the existing web unit tests)_
- **AC-9** Given a user who adds two FTP results with weights, then the drawing's labels are in W/kg and the box has both
  values, in English and the light theme and in Polish and the dark one, on an iPad-sized and a phone-sized viewport.
  _(end-to-end)_

## Out of scope

- A switch between watts and W/kg, or both lines in one chart.
- The API: `wattsPerKilogram`, its rule and its rounding.
- The FTP tile and the list of results.
- Smoothed lines (task 86).
- An axis that could start just below 0: that takes a W/kg under 0.25, for example 50 W at more than 200 kg.

## Decisions

From the plan (2026-12-24):

- The line and the axis are in W/kg. The box and the table keep both values, and the tile stays as it is.

Following from it, with no choice left:

- The watts stay first in the box: it is the order used since task 78, and the watts are what the user entered.
- The axis is worked out in whole hundredths of a W/kg, which the API's two decimals are, and divided only at the end. With
  plain decimals, 3.15 alone gives an axis from 2.8000000000000003 in steps of 0.2, instead of from 2.9 in steps of 0.1: the
  rounding error moves an end by a step, and also makes six steps count as slightly more than six, the most allowed.

From the owner's answers (2026-12-24):

- Q1: a result without a W/kg isn't on the chart at all, and nothing says so while others are drawn: every result added
  since task 83 has a weight, so this only concerns a few old ones. Rejected: a box with only the watts at its date (it
  would open where nothing is drawn); a line under the chart that counts the missing ones.
- Q2: a period whose results all lack a W/kg has a message of its own. Rejected: "Nothing in this period." (untrue, as the
  tile shows a result); drawing the watts instead (the axis would change its unit between periods).
  - EN: "No result in this period has a weight from the same day. Add that day's weight to see it here."
  - PL: "Żaden wynik w tym okresie nie ma wagi z tego samego dnia. Dodaj wagę z tego dnia, aby zobaczyć go tutaj."
- Q3: the axis covers at least 0.5 W/kg, which is what 40 W is for a rider of 80 kg. Rejected: 0.3 (small losses look
  steep too); 1 (a good season's rise takes a quarter of the height).
- Q4: the subtitle says what W/kg means. Rejected: today's sentence with "in W/kg", which the axis already shows.
  - EN: "The power you can hold for about an hour, per kilogram of body weight."
  - PL: "Moc, którą możesz utrzymać przez około godzinę, na kilogram masy ciała."

## Open questions

None.

## Scope changes

Applied to `project-scope.md` when built, in Body measures → FTP chart:

- One line in W/kg (task 85, 2026-12-24; in watts before), a point for each date with a result and a weighing. A result
  without a W/kg isn't on the chart; when a period has only such results, the card says so.
- The axis doesn't start at 0 and covers at least 0.5 W/kg, in place of 40 W.
- The box keeps the date, the watts and the W/kg. The sentence "The line and the axis stay in watts" goes.

## Plan

A small task: only the web app changes, with no change to the API, its contract or the database.

**Approach.** The scale of a chart is already an object of its own (`ChartScale`), so the drawing doesn't change: `ftpScale` gives
another height, axis and label. `FtpCard` leaves out the points without a W/kg before it passes them on, so the shared card
needs no rule about FTP, and the scale's point always has a number.

**Changes** (under `web/projects/workouterr/`)

- `charts/chart-format.ts`: `FtpPoint` has `wattsPerKilogram: number`. `ftpAxis` works in hundredths. `axisInSteps` takes the
  smallest step to try, 1 unless told otherwise; the FTP's is 10 hundredths. `formatAxisWatts` becomes
  `formatAxisWattsPerKilogram`.
- `measures/ftp-card/`: the filter, and the message for a period with results but no W/kg.
- `charts/chart-card/`: `ChartTexts` gets an optional text for an empty period; without it, today's message.
- `public/i18n/en.json`, `pl.json`: the subtitle and the message.
- `web/e2e/measures.spec.ts`: the labels of the drawing (AC-9).
- Notes: `features/charts/CLAUDE.md` and `docs/design/README.md`, which say the FTP is in watts, and
  `features/measures/CLAUDE.md`, for the points left out.

**Order of work**, each step ending green: 1. the empty text of `ChartCard` (part of AC-6); 2. the scale and the filter
together, as the scale's type needs a number (AC-1 to AC-8); 3. the subtitle; 4. the end-to-end test (AC-9); 5. the scope and
the notes, then `npm run lint`, `npm run build`, `npm test -- --watch=false` and `npm run e2e`. In step 2 the existing tests
that expect watts on the axis change with the rule.

**Deploy and risks**: no migration or configuration, any day.

- After the deploy, old results without a weighing on their date leave the chart. Nothing stored changes, and adding the
  day's weight brings them back.
- "3.2 W/kg" is wider than "250 W", so the drawing is a little narrower on a phone. The end-to-end test checks that the box
  still fits.
- The session screen isn't touched, so `/ipad-check` isn't due.
