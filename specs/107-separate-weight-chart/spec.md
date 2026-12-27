---
task: 107
status: approved
---

# 107. Weight and measures apart

## Why

"Changes over time" draws the weight and four measures as five lines on one axis. Kilograms and centimetres can't share an axis,
so every line is a change in %, and the weight, the line looked at most, can't be read in kg without a tap. The owner wants the
weight on a chart of its own, and the measures on another (plan, task 107). This changes task 72's one chart
(`project-scope.md`, Body measures, Changes over time).

## Today

- **The card** (`ChangesCard`, on the shared `ChartCard`) has up to five lines, each the change in % since its own first value in the
  period, on an axis of at least -2% to +2%. It has the periods 3 months (at first), 1 year and All, and a legend of all five
  lines, with "Weight trend" last while there is one.
- **The points**: the weight has one a week, its average, drawn on the week's Saturday; a measure has one on each date it was taken.
- **The trend** is the weight's alone. It is drawn by its `changePercent`, and its sentence for screen readers is in kg.
- **The box** is headed by the marked date and has a row for each line started by then: the real value, the change in %, and the point's own
  date when that is earlier. The weight's row always names its week.
- **The request**: the `Measures` page makes one, `GET /api/body/chart`, again after every add or delete, and keeps the last answer
  (`lastChart`) while another period loads. The answer has the five lines, each point with its `value` and `changePercent`, and
  `weightTrend`, whose ends have both too.
- **Nothing to show**: `hasEntries` is true with a weight or measures. Without either, the card says what will appear.
- **The FTP** has a card of its own under this one, with its own request and period.

## Behaviour

- Under "Latest" there are two cards, "Weight over time" and "Measures over time", then "FTP". Each is as wide as the page.
- **"Weight over time"** has the weight's line in kg, with its trend. The axis is in whole kilograms, doesn't start at 0 and covers at
  least 4 kg. The legend is "Weight", then "Trend" while there is one.
- Its box is headed by the week, "This week" or its dates, and has the average in kg and the change in % since the first week in the period.
- **"Measures over time"** has the lines of the chest, arm, waist and leg in centimetres, with no trend. The axis is in whole
  centimetres, doesn't start at 0 and covers at least 4 cm, so a measure taken alone shows its changes. With all four it runs from the
  arm to the chest, and a change of 1 or 2 cm is a small step.
- Its box has the centimetres, the change in % since the measure's first value in the period, and its own date when it is earlier.
- Each card opens on 3 months and has its own switch of 3 months, 1 year and All. Changing one leaves the other as it is, with its
  box if one is open.
- While another period loads, that card alone keeps its old lines, and a tap on them does nothing.
- When one card's points can't be loaded, it says so and offers another try; the other cards still work.
- An added or deleted entry of any kind shows on both cards, each still on its period.
- Without any weight, the first card says "Add a weight, and this chart will show how it changes."; without any measures, the
  second says the same of them. Such a card has no switch and no legend.
- A card whose kind has entries, but none in the period, says "Nothing in this period." So a user who took only measures in the last 3 months
  now sees that on the weight's card, where the shared chart just had no line for it.
- The colours, the markers, the smooth curves and the dates of the points stay as they are.
- Screen readers get a table for each card, and the trend's sentence, in kg, on the weight's alone.

**For clients**: nothing changes. A tab left open keeps its one chart. The new app asks for the same address twice, once for each card.

## Acceptance criteria

The weight's card:

- **AC-1** Given weights and measures, then "Weight over time" has the weight's line alone, drawn by its kilograms, and its legend is
  "Weight" and "Trend". _(web unit test)_
- **AC-2** Given averages of 82.0 and 82.2 kg, then the axis is 80 to 85 kg in steps of 1; given one of 82.0 kg, 80 to 84; given 78.0 to 102.5 kg, 75 to
  105 in steps of 5. _(web unit test)_
- **AC-3** Given a trend with an end above or below every point, then the axis has room for it. _(web unit test)_
- **AC-4** Given a trend from 83.0 to 81.6 kg, then its ends are drawn at those kilograms, in the colour of the line, and screen readers get "Trend:
  from 83.0 kg to 81.6 kg."; given fewer than three weeks, or an answer without the field, there is none. _(web unit test)_
- **AC-5** When a point is tapped, then the box is headed by its week ("This week" for the current one) and has "82.2 kg" and
  "-1.0%", with the week written once. _(web unit test)_

The measures' card:

- **AC-6** Given weights and measures, then "Measures over time" has the four measures' lines, drawn by their centimetres, a legend of
  those four, and neither a trend nor its sentence. _(web unit test)_
- **AC-7** When a date is tapped, then the box has each measure started by then, in cm, with its change, and its own date when earlier.
  _(web unit test)_
- **AC-19** Given an arm of 38.0 cm and a chest of 103.5 cm, then the measures' axis is 20 to 120 cm in steps of 20; given a waist of
  86.0 cm alone, 84 to 88 in steps of 1. _(web unit test)_

Both on the page:

- **AC-8** Then the page has "Latest", "Weight over time", "Measures over time" and, with a result, "FTP", in this order. _(web unit
  test)_
- **AC-9** Then both open on 3 months and offer 3 months, 1 year and All. When one's period is changed, one request is made, that card
  keeps its old lines until the answer, and the other keeps its period and lines. _(web unit test, for each card)_
- **AC-10** Given 1 year on one card and All on the other, when an entry is added or deleted, then both ask again, each for its own
  period. _(web unit test)_
- **AC-11** When one card's request fails, then that card alone says so, and its "Try again" asks for its points alone. _(web unit
  test, for each card)_
- **AC-12** Given only weights, then the measures' card has its own sentence and no switch, and the weight's its line; given only measures, the
  other way round; given neither, both have their sentences. _(web unit test)_
- **AC-13** Given a weight of 4 months ago and measures of today, then on 3 months the weight's card says "Nothing in this period."
  and keeps its switch, and the measures have their points. _(web unit test)_
- **AC-14** When the first weight is added, then its card gets its point and its switch. The same for the first measures. _(end-to-end)_
- **AC-15** Given both kinds over more than a year, then each card's line, box and switch work with a tap and a mouse, the box and the
  header stay inside the card, and nothing scrolls sideways. In English and the light theme, and in Polish and the dark one, on an iPad-sized
  and a phone-sized viewport. _(end-to-end)_
- **AC-16** Then the demo has both cards with their lines, and the weight's trend. _(end-to-end)_
- **AC-17** Then "Changes over time" ("Zmiany w czasie") and "Weight trend" ("Trend wagi") are in neither language file. _(the check
  of the translation keys, and a search)_
- **AC-18** Then the API and the OpenAPI document are unchanged. _(no diff under `api/` or `contracts/`)_

## Out of scope

- The FTP chart, its place in the "Latest" card, and its period.
- Removing the weight's `changePercent` or the trend's from the API: open tabs draw by them.
- A trend for the measures, a goal weight, and single weighings on the chart.
- Weight in pounds.

## Decisions

From the plan (2026-12-26):

- Two cards: the weight alone, and the four measures. Only the weight has a trend. The points stay as they are.
- Only the web app changes.

Found while reading the code (2026-12-27), with no choice left:

- Whether a kind has entries comes from the overview (`recentWeights`, `recentMeasures`), as an empty period can't tell. A weight
  added with an FTP result counts, as it is an ordinary weighing.
- The trend's end is drawn by its `value`, rounded to 0.1 kg like the points. No new field is needed.
- Both axes are worked out in whole tenths of their unit, as the FTP's is in hundredths: a rounding error in the decimals
  could move an end by a step.

From the owner's answers (2026-12-27), all but Q1 as recommended:

- Q1: the weight is drawn in kg and the measures in cm, so both are read straight from their axes. Accepted: with all four measures
  the axis covers about 100 cm, where 1 cm is about 2 pixels, so the lines look flat; the box has the exact change. Rejected: the measures in
  %, as recommended, which shows small changes better but needs a tap to read a value; and both in %.
- Q2: the weight's axis covers at least 4 kg, about today's ±2%. Rejected: 2 kg, which magnifies the swing of water and meals; and
  10 kg, on which a month's 1 kg is hard to see. The measures' axis, new with Q1, covers at least 4 cm by the same rule.
- Q3: the weight's box is headed by the week, with the average and the change in %. Rejected: the week's Saturday as today, a day nobody
  weighed on and often one still to come; and the change in kg, which the API doesn't send.
- Q4: "Weight over time" and "Measures over time" ("Waga w czasie", "Pomiary w czasie"). The subtitles: "Each week's average. The
  change is since the first week in the period." and "The change is since the first value in the period." Rejected: "Weight" and
  "Measures", the names of a tile and of the page.
- Q5: weight, measures, FTP, each over the whole width. Rejected: two side by side, too narrow beside the sidebar; and the FTP first.
- Q6: a period for each card, both opening on 3 months. Rejected: one switch for both, the only shared one in the app. Accepted: the
  weight and the waist are harder to compare.
- Q7: a card without an entry of its kind stays, with its own sentence. Rejected: hiding it, which doesn't say the chart exists.

## Open questions

None.

## Scope changes

To `project-scope.md`, when built:

- **Body measures → Changes over time** becomes two entries, "Weight over time" and "Measures over time" (task 107), with what they
  share (periods, smooth curves, the box by tap and hover, messages, the table) said once. The weight: in kg, the axis covering at least 4 kg and not
  starting at 0, the trend in kg, the box headed by the week. The measures: in cm, the axis covering at least 4 cm and not starting at 0, without a
  trend, the change in % in the box. Accepted that with all four the lines look flat.
- **Body measures → One card** and the FTP chart: their mentions of "Changes over time" name the measures' or the weight's chart.
- **Progress → Trend**: the weight's trend is on "Weight over time", and the legend calls it "Trend" on every chart.
- **Progress → Volume chart**: "All" is on the FTP chart and on both of these; the reference for a tap or a hover follows the new entry.
- Also `docs/design/README.md`: the list of charts that aren't in the mockups.

## Plan

A small task: the web app only, with no change to the API, its contract or the database.

**Approach.** The page keeps making the requests, as today, but through a function, `bodyChart(today)`, that holds one card's period, its
`httpResource` and its last answer. The page calls it twice, and each card stays a component that only shows what it gets. Rejected:

- *each card making its own request*, as `FtpCard` does: the cards are there only once the overview has answered, so the charts would
  load one round trip later than today, and a failed reload of the overview would forget the picked periods;
- *one request shared while the periods are equal*: it saves one small request when the page opens, and ties together two loads that must
  fail and retry apart.

**Changes** (under `web/projects/workouterr/src/app/features/`)

- `measures/body-chart.ts` (new): `bodyChart(today)`, with `period`, `lastAnswer`, `failed`, `loading` and `reload`. It calls
  `httpResource`, so it runs in a field initializer of the page.
- `measures/measures.ts`, `.html`: `weightChart` and `measuresChart` in place of `chart`, `period` and `lastChart`; `hasEntries` becomes
  `hasWeights` and `hasMeasures`; `reloadIf` reloads both.
- `measures/weight-chart-card/` (new) and `measures/measures-chart-card/` (from `changes-card/`, which goes).
- `measures/chart-lines.ts`: the weight's look apart from the four measures'.
- `charts/chart-format.ts`: `weightScale` and `measuresScale` (kg and cm, both with the change as a text), on one axis function in
  tenths. What `ftpAxis` does (a least range, widened evenly, in whole small units) becomes a function they all use. `changeScale`,
  `changeAxis` and `formatAxisChange` go: no chart is drawn in % any more.
- `public/i18n/en.json`, `pl.json`: `measures.changes` gives way to the texts of the two cards.
- Notes: `measures/CLAUDE.md`, `charts/CLAUDE.md` (the scales, the charts with All), `docs/design/README.md`.

**Tests**, written or changed first and seen failing, except the guards:

| Criterion | Test | Where |
| --------- | ---- | ----- |
| AC-1, AC-4, AC-5 | the line, the trend and the box in kg | `weight-chart-card.spec.ts` |
| AC-2, AC-3, AC-19 | the axis of kg and cm: narrow, single, wide, with a trend; the tests of `ftpAxis` (guard) | `chart-format.spec.ts` |
| AC-6, AC-7 | the tests of `changes-card.spec.ts`, without the weight | `measures-chart-card.spec.ts` |
| AC-8 to AC-13 | the page with two chart requests | `measures.spec.ts` |
| AC-14, AC-15 | the tests of "Changes over time", for each card | `e2e/measures.spec.ts` |
| AC-16 | the demo's Measures page | `e2e/demo.spec.ts` |
| AC-17 | the check of the translation keys, and `grep` | `npm test`, by hand |
| AC-18 | `git diff --stat main -- api contracts` | by hand |

**Order**: the axis and the scales; `bodyChart`, with the one card still on it; the weight's card beside the old one; the old one cut
to the measures, in cm, and renamed; the end-to-end tests; the scope and the notes. Each step ends with the unit tests passing.

**Deploy and risks**: no migration or configuration, and a tab left open works on. The likeliest mistake is in the tests: two requests
now have the same address when both cards are on one period, so `expectOne` fails and the specs must match both. The session screen isn't
touched, so no iPad check is due.
