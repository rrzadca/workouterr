---
task: 72
status: done
---

# 72. Chart of the weight and the measures

## Why

The Measures page (task 71) says where the user stands, not how they got there. Every entry has been stored since then,
"for a history or a chart later" (`project-scope.md`, Body measures). This task shows how the weight and the four
measures change over time, together: whether the waist follows the weight down while the arm holds is the interesting
part, and it needs all the lines on one chart.

Kilograms and centimetres can't share an axis, so each line is the change in % since its own first value.

## Today

- **The page** (`/measures`): a Weight card (the week's average, its difference from the week before, the last five
  entries) and a Measures card (each measure's last value, the last five entries). Side by side on the iPad in
  landscape, one under the other in portrait and on a phone.
- **The API**: `GET /api/body?today=` answers that page and nothing older than the last five entries of each kind. A
  week's average is the plain mean of its weights, rounded to one decimal, halves away from zero.
- **Charts**: the Progress page draws one exercise's sessions as bars, in plain HTML. A tapped bar's value shows under
  the chart, the latest until then. There is no chart library in the app.
- **Bundle**: the first load has a budget (a warning at 700 kB, an error at 1 MB).
- **Demo accounts**: 12 weights over four weeks and two sets of measures.
- **Colours**: the tokens have one accent and the status colours; none for the lines of a chart.

## Behaviour

**The chart**

- A third card, "Changes over time" ("Zmiany w czasie"), sits under the other two, over the page's whole width.
- It has up to five lines: weight, chest, arm, waist and leg. Each starts at 0% at its first value in the period shown,
  and every later point is the change since that value.
- The weight's line follows each week's average, the same number the Weight card shows. It is drawn at the week's
  Saturday, the day the owner takes the measures, so both stand on one date.
- The current week's point is at its Saturday from its first weighing, so until then it lies ahead of today, and the chart
  runs to that Saturday.
- A measure has a point on each date it was taken. An entry without it leaves no gap: the line goes straight to the next
  value.
- The dates are spaced by real time: three weeks without an entry are three times as wide as one.
- The weight's line is a thicker rose one. The measures are thinner, in blues and greens, each with its own marker shape,
  so colour is never the only difference.
- The horizontal axis runs from the first point to the last one, not over the whole period, so two weeks of entries fill the
  card.
- The vertical axis always covers at least −2% to +2%, so a change of 0.1% doesn't look like a cliff.

**The period**

- A switch offers 3 months, 1 year and All. The page opens on 3 months.
- A period starts on the Monday of the week that holds the same day 3 months (or 1 year) ago, so its first week is whole.
- Changing the period changes where each line starts, so the percentages change too.

**Tapping a date**

- Under the chart, one row per line gives its colour and marker, its name, the real value ("82.4 kg", "86.5 cm") and the
  change ("−1.7%"). These rows are the chart's legend too.
- Until a tap, they show the latest date. A tap picks the nearest date with a point, and a vertical line marks it.
- Each row shows the line's last value up to that date, with the date (or the week) it comes from. A line that hasn't
  started by then shows a dash.

**Little or no data**

- A line with one value in the period is a single marker at 0%.
- With nothing in the period, the card says so and keeps the switch. With no entries at all, it says what will appear
  there, and has no switch.

**Around it**

- After an entry is added or deleted, the chart follows, like the cards.
- If the chart's data can't be loaded, its card says so with "Try again"; the other two cards still work.
- If the drawing's own code can't be loaded, "Couldn't draw the chart." and "Reload the page" take its place; the rows stay.
- A screen reader gets a table of the same points, with dates, real values and changes, instead of the drawing.
- The chart follows a change of theme or language at once, and doesn't animate under reduced motion.
- A new demo account has twelve weeks of weights and of measures: three weights and one set of measures a week.

### Worked example

Weekly averages of 83.0, 82.4 and 81.6 kg give 0%, −0.7% and −1.7%:
(82.4 − 83.0) / 83.0 = −0.723%, and (81.6 − 83.0) / 83.0 = −1.687%.

### The demo's entries

The existing entries stay; these are added. The measures come every 7 days; their weekday
depends on the day the demo is created, like every date in the template.

| Days ago   | Weights, kg      | Days ago   | Weights, kg      |
| ---------- | ---------------- | ---------- | ---------------- |
| 82, 80, 78 | 85.3, 85.5, 85.1 | 54, 52, 50 | 84.4, 84.1, 84.2 |
| 75, 73, 71 | 85.2, 84.9, 85.0 | 47, 45, 43 | 84.0, 84.1, 83.7 |
| 68, 66, 64 | 84.8, 84.9, 84.5 | 40, 38, 36 | 83.8, 83.5, 83.7 |
| 61, 59, 57 | 84.6, 84.3, 84.5 | 33, 31, 29 | 83.4, 83.5, 83.2 |

| Days ago | Chest, cm | Arm, cm | Waist, cm | Leg, cm |
| -------: | --------: | ------: | --------: | ------: |
|       79 |       102 |      35 |      91.5 |      57 |
|       72 |       102 |      35 |        91 |      57 |
|       65 |       102 |      35 |        91 |    57.5 |
|       58 |     102.5 |      35 |      90.5 |    57.5 |
|       51 |     102.5 |    35.5 |        90 |    57.5 |
|       44 |     102.5 |    35.5 |      89.5 |    57.5 |
|       37 |       103 |    35.5 |        89 |      58 |
|       30 |       103 |    35.5 |      88.5 |      58 |
|       16 |     103.5 |      36 |      87.5 |      58 |
|        9 |     103.5 |      36 |        87 |    58.5 |

## Acceptance criteria

**The changes** (hand-computed cases)

- **AC-1** Given several values, then the first is 0% and each later one is its change since the first: a rise is
  positive, a fall negative, an equal value 0%. _(domain case)_
- **AC-2** Given a change that falls halfway between two tenths, up or down, then it is rounded away from zero to one
  decimal (0.25% gives 0.3%, −0.25% gives −0.3%). _(domain case)_
- **AC-3** Given a week with several weights, then its point is their mean rounded to one decimal, at the week's Saturday,
  and the change is worked out from the rounded averages. A week without a weight has no point. _(domain case)_
- **AC-4** Given an entry without a measure, then that measure has no point on its date, and its next change is still
  since the first value. _(domain case)_
- **AC-5** Given one value, then there is one point at 0%; given none, no point. _(domain case)_
- **AC-6** Given two measures entries on one date, then each measure has one point there: the value from the entry added
  later, or the earlier entry's when the later one lacks it. _(domain case)_

**The points, API**

- **AC-7** Given entries added in any order, then each line's points come oldest first, each with its date, its real
  value and its change. _(API test)_
- **AC-8** Given a period of 3 months or 1 year, then an entry on its first Monday is in and one on the Sunday before is
  out, and the change starts from the first value inside. "All" has every entry. _(API test)_
- **AC-9** Given a start that falls on a day the month doesn't have (3 months before 31 May), then the month's last day
  is used. _(API test)_
- **AC-10** Given an entry dated after the current week's Sunday, then it waits for its own week, as on the Weight card.
  _(API test)_
- **AC-11** Given no entries, then the answer is five empty lines, not an error; given an unknown period or no date, a 400. _(API test)_
- **AC-12** Given two users, then neither sees the other's points; without a login the answer is a 401. _(API test)_
- **AC-13** Given entries, then the chart's last weekly average equals the one `GET /api/body` answers. _(API test)_
- **AC-14** The contract is only added to, and no log line holds a weight or a measure. _(OpenAPI check, API
  test)_

**The page**

- **AC-15** Given several entries, then the card has a line for each value that has points, and rows with the latest
  values, dates and changes. _(web unit test)_
- **AC-16** Given a tapped date, then every row shows its line's last value up to it, with that value's own date; a line
  that hasn't started shows a dash. _(web unit test)_
- **AC-17** Given another period, then the page asks for it and shows its answer; the old lines stay until it comes.
  _(web unit test)_
- **AC-18** Given an entry added or deleted, then the chart asks again and follows. _(web unit test)_
- **AC-19** Given one entry, nothing in the period, or nothing at all, then the card shows what Behaviour says for each.
  _(web unit test)_
- **AC-20** Given a failed load, then only the chart's card says so, and "Try again" asks again. Given the drawing's
  code fails to load, then the message and "Reload the page" show in its place and the rows stay. _(web unit test)_
- **AC-21** The table for screen readers has every point of the period, in the language on screen; the drawing is hidden
  from them. _(web unit test)_
- **AC-22** Given a change of theme, then the lines take the new theme's colours without a reload; under reduced motion
  nothing animates. _(web unit test)_
- **AC-23** Given the page is left, then the drawing and its resize observer are disposed of. _(web unit test)_
- **AC-24** The first load stays within its budget and holds no chart code, and the page doesn't jump when the chart
  arrives. _(the build's budget and file list; the jump end-to-end)_

**Demo and whole flow**

- **AC-25** Given a new demo, then it has the entries above, every full week with three weights and one set of measures, and the 3-month chart
  shows all five lines. _(API test)_
- **AC-26** Given a new user who adds weights in two weeks and measures on two dates, then the chart shows the weight's
  and the measures' lines, and a tap shows the real values: in English and the light theme, and in Polish and the dark
  theme with decimal commas; on the iPad both ways up, and on a phone. _(end-to-end)_
- **AC-27** The chart draws under the production Content-Security-Policy, with no violation in the console. _(manual
  check on the local production stack: the end-to-end tests run on `ng serve`, which doesn't send the policy)_
- **AC-28** The lines can be told apart and the taps land on the iPad, in both themes. _(manual check: judged by eye and
  finger)_

## Out of scope

- Zooming, panning, picking any two dates, comparing two periods.
- Goals, trend lines, forecasts, BMI.
- A list of all entries, and deleting one from the chart.
- Moving the Progress page's bar chart to ECharts.
- Remembering the chosen period.

## Decisions

- 2026-12-23 (the plan): one chart and one axis for all five, as the change in % since the first value in the period;
  the weight as weekly averages; the API works out averages and changes from exact decimals, and the browser only draws.
- 2026-12-23 (the plan): Apache ECharts 6.1 in a component of our own, only the parts used, loaded apart from the first
  load; SVG; no zooming; the Progress page keeps its bars; no schema change.
- 2026-12-23: the legal texts and `legalVersion` stay: no new data is stored, and it is shown only to its owner.
- 2026-12-23, Q1: the colours below, as new tokens. Every pair passes a calculated check for normal vision and the two
  common red-green colour blindnesses, on the card's colour in each theme, with a contrast of at least 3:1. The rose is
  related to the error red (`#d64545`), so it is only ever a line, never text or a border. The rare blue-yellow colour
  blindness can confuse two of the measures in the dark theme, which is what the marker shapes are for. Rejected: blues
  and greens close to the brand's, as similar ones are hard to tell apart.

| Line   | Token            | Light     | Dark      | Reads as           | Marker   |
| ------ | ---------------- | --------- | --------- | ------------------ | -------- |
| Weight | `--chart-weight` | `#b8325f` | `#d24d75` | rose, thicker line | circle   |
| Chest  | `--chart-chest`  | `#3c41ae` | `#5863d3` | indigo             | square   |
| Arm    | `--chart-arm`    | `#2098db` | `#20a7ba` | sky blue / cyan    | triangle |
| Waist  | `--chart-waist`  | `#5ea529` | `#20b339` | bright green       | diamond  |
| Leg    | `--chart-leg`    | `#455c01` | `#3b793f` | olive / dark green | pin      |

- 2026-12-23, Q2: 3 months, 1 year and All, opening on 3 months. Rejected: 1 month (four or five points, mostly noise);
  opening on All (the percentages would count from the first day ever).
- 2026-12-23, Q3: the change is worked out from the values as shown, to one decimal, halves away from zero, so anyone can
  check it from the screen. Rejected: the unrounded averages.
- 2026-12-23, Q4: a week's average is drawn at its Saturday. The owner takes the measures on Saturdays, so the weight and
  the measures share a date and one tap shows both. The point doesn't move as the week fills up, at the price of lying
  ahead of today until Saturday. Measures taken on another day keep their own date. Rejected: Monday (recommended at
  first, as never in the future, but five days from the measures); the last weighing's date (moves with each entry).
- 2026-12-23, Q5: no single weighings on the chart. Rejected: faint points (hiding the daily swing is why the average
  exists).
- 2026-12-23, Q6: the chart sits under the two cards, full width, at every screen size, so adding an entry stays where it
  is. Rejected: above them (on a phone both Add buttons would move below the first screen).
- 2026-12-23, Q7: one value is a marker at 0%; none is a line of text in the card. Rejected: no card until a line has two
  values.
- 2026-12-23, Q8: of two measures entries on one date, the one added later wins, measure by measure, as for the last
  values. Rejected: their mean.
- 2026-12-23, Q9: a tap fills the rows under the chart with each line's last value up to that date, and where it is from.
  Rejected: a dash for a line with no point on that exact date (mostly dashes); a floating box (covers the lines).
- 2026-12-23, Q10: the rows are the legend and don't hide lines. It can be added later without an API change.
- 2026-12-23, Q11: a screen reader gets a table of every point, hidden from sight. Rejected: a sentence per line (loses the
  history); a table everyone can open.
- 2026-12-23, Q12: a new demo has twelve weeks of weights and of measures, one set a week. Rejected: the four weeks and two
  sets of today; twelve weeks of weights with five sets of measures. Only new demos get them.
- 2026-12-23, Q13: the axis covers at least −2% to +2% (2% is about 1.6 kg at 82 kg). Rejected: always fitting the data,
  noise included.
- 2026-12-23 (plan, Q1): the horizontal axis covers the data, not the period. Rejected: the whole period (a new user
  would get a few points at the right edge). The cost: with little data, two periods can look the same.
- 2026-12-23 (plan, Q2): a message with "Reload the page" when the drawing's code can't be loaded, as in a tab left open
  across a deploy. Rejected: the rows alone, under an empty space.
- 2026-12-23 (after the build): the chest replaces the neck everywhere, the demo's entries included (task 71's two sets
  now read 103 and 103.5 cm). The neck was live for a day, so this breaks the contract and changes the schema:
  - The migration drops `neck_cm`, deletes the entries that held only a neck, and adds `chest_cm`.
  - The web build is 0.0.1 and `Clients:MinimumVersion` turns older ones away with a 426.
  - The legal texts name the chest, so `legalVersion` moves and every account is asked again. This replaces the
    decision above that they stay.
  - Rejected: keeping the neck hidden in the API (an unused field for good).

## Open questions

None.

## Scope changes

**`project-scope.md`**

- **Body measures**: the last item ("for a history or a chart later (not in V1)") is replaced by the chart: its lines, the
  change and its rounding, the week's date, the periods, the tap, little or no data, the screen reader's table.
- **Accounts → Demo accounts**: "four weeks of weights and two sets of body measures" becomes "twelve weeks of weights and
  of body measures (tasks 71 and 72)".
- **Non-functional requirements → Multilanguage**: the chart's axis, dates and values follow the language on screen.
- **Tech stack and hosting**: Apache ECharts for the Measures chart, and why only its used parts are loaded.

**`docs/design/README.md`**: the chart joins "Not in the mockups".
