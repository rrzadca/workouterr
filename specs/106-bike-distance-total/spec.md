---
task: 106
status: approved
---

# 106. Total distance on "Bike distances"

## Why

The "Bike distances" card shows how far the user rode in each week or month, but not how far in all of them together: that
takes adding up 13 or more bars by hand, and the bars are rounded. The owner wants the sum on the card, for the period or year shown
(plan, task 106). It adds to the distance charts of tasks 75 and 76 (`project-scope.md`, Progress).

## Today

- **The card** (`DistanceCard`, twice on the page: rides, and walks and runs) draws a line for each sport and, for the rides,
  the bars of "All rides". It opens on 1 year; a switch offers 3 months, and a select a calendar year. While another
  choice loads, the old drawing stays (`lastAnswerOf`).
- **The shared frame** (`ChartCard`, used by every chart on the Progress and Measures pages) has the title and subtitle with the
  switch and the select beside them, or under them on a phone; then the drawing, or a sentence when there is nothing; then
  the legend. It has no place for a number.
- **The rule** (`DistanceChartRules.Chart`, C# only) adds up exact metres into the lines and the bars (`Totals`), each rounded once
  to 0.1 km, halves away from zero and at least 0.1 km. Nothing adds up the whole period.
- **The API**: `GET /api/progress/distances/bike` and `/on-foot` share one answer: `step`, `lines` and the optional `totals`, which is
  null on foot.
- **The days shown**: 3 months is whole weeks and 1 year whole calendar months, the first one included. So on 17 December 2026,
  "1 year" runs from 1 December 2025: 13 bars.
- **The same rides elsewhere**: a year's bar on "Bike distance by year", and the rides on the start page's "This year" card.
  Only that card separates thousands.

## Behaviour

- "Bike distances" shows the distance of all rides in the days shown: the label "All rides" ("Wszystkie jazdy") and a large
  number, "1,234.5 km". It stands in the middle of the card's header: the title on the left, the total, then the switch and the
  select on the right. The subtitle is under them, over the whole width.
- Where the three don't fit in one row, as on a phone, the title and the total share the first row, the subtitle is under
  them, and the switch and the select go under it together.
- It counts what the bars count: the same six kinds of rides in the same weeks or months, the first one whole and the current
  one with what is in it so far.
- It is added up from exact metres and rounded once, so it can differ slightly from the sum of the bars as written.
- Another period or year brings its own total. Until it arrives, the old total stays with the old bars, and both change
  together.
- A picked year's total is that year's bar on "Bike distance by year". The current year's is also the distance of bike rides on
  the "This year" card.
- Without a ride in the period or year there is no total: the card says "Nothing in 2024." as today.
- While the first answer loads, and when loading fails, there is no total.
- Screen readers read the title, the subtitle, the label with the number, then the switch and the select. A change isn't announced by itself, as with
  the rest of the card.
- "Walking and running distances" and every other chart look as they do today.

**For clients**: both addresses answer one more optional field, the total in km, to one decimal. It is null on foot and
without a ride in the days shown. A tab left open ignores it, and the new app shows no total when an answer lacks it.

## Acceptance criteria

The rule and the API:

- **AC-1** Given rides in several weeks, then the total is that of all of them, the whole first week and the current week so far
  included, and a ride before the first week or after the current one is not in it. _(domain case)_
- **AC-2** Given the same by months, then the same holds for the first and the current month. _(domain case)_
- **AC-3** Given a picked year, then the total has the rides from January 1 to December 31 and no other. _(domain case)_
- **AC-4** Given rides of 10.04 km in each of three weeks, then the bars are 10 km each and the total is 30.1 km.
  _(domain case)_
- **AC-5** Given one ride of 40 m, then the total is 0.1 km. _(domain case)_
- **AC-6** Given rides only outside the days shown, or none at all, then there is no total. _(domain case)_
- **AC-7** Given rides of several kinds, a walk, and another user's ride, when the bike chart is asked for with 3 months, 1 year or a
  year, then its total has the user's rides alone. _(API test)_
- **AC-8** Given a run and a ride, then the total is null on foot; and it is null on the bike chart of a period without a ride.
  _(API test)_
- **AC-9** Given rides around New Year and in the current year, then a picked year's total equals its bar on "Bike distance by year",
  and the current year's also equals the rides of the "This year" card. _(API test)_
- **AC-10** Then the OpenAPI document gains the one optional field, and nothing in it is removed or newly required.
  _(diff of the document, and `check-openapi.sh`)_

The card:

- **AC-11** Given a total of 1234.5 km, then the card shows "All rides" and "1,234.5 km" in the header, after the title and before the switch; in
  Polish "Wszystkie jazdy" and "1234,5 km", and 12,345.6 km is "12 345,6 km". _(web unit test)_
- **AC-12** When another period is picked, then the old total stays until the answer arrives, and then the new one shows. The same for a
  year, and for going back to the period. _(web unit test)_
- **AC-13** Given an answer without a ride in the picked year, then the card says "Nothing in 2024." and shows no total.
  _(web unit test)_
- **AC-14** Given an answer without the field, or with null, then there is no total, and the lines and bars are drawn as today.
  _(web unit test)_
- **AC-15** When the first answer is loading, or loading fails, then there is no total. _(web unit test)_
- **AC-16** Then the label and the number are a pair for screen readers (a term and its value).
  _(web unit test)_
- **AC-17** Then "Walking and running distances" has no total, and a `ChartCard` that isn't given one has nothing in its place.
  _(web unit test)_
- **AC-18** Given rides in two years, when the user goes from 1 year to a year with rides, one without, and back, then the total
  follows, it and the header stay inside the card, and nothing scrolls sideways. In English and the light theme, and in Polish and
  the dark one, on an iPad-sized and a phone-sized viewport. _(end-to-end)_
- **AC-19** Then on an iPad in landscape the title, the total and the switch with the select stand in one row, in this order; on a
  phone the title and the total stand in one row, with the switch and the select under them. The switch and the select stay in
  place when a year without a ride takes the total away. _(end-to-end)_

## Out of scope

- A total on foot, or for each sport (Q5).
- Comparing with the period or year before.
- Separating thousands in the box, on the axis and in the table: they write "1240 km", as every chart does.
- The days that 3 months and 1 year cover.

## Decisions

From the plan (2026-12-27):

- The total covers the six kinds of "All rides", and follows the period and the year.
- The API works it out, from exact metres, in an optional field. Rejected: adding up the bars in the browser, whose rounding
  would show.

From the owner's answers (2026-12-27), all but Q2 as recommended:

- Q1: the total counts the days of the bars, so the two never disagree; "1 year" can hold up to a month more than a year. Rejected:
  exactly 3 months or 1 year back from today, which would leave out rides that the first bar has.
- Q2: the total stands in the header, in the middle of three columns: the title, the total, the switch with the select. Rejected: a
  row of its own above the drawing, as recommended, which makes the card higher; and the legend, where it is easily missed. The
  label is small and grey, with the number under it at 22 px in the figures' font, as the BMI in its dialog. Corrected with the plan (2026-12-27): the
  subtitle has a line of its own under the three, as beside them it would be a narrow column of four or five lines (`plan.md`, Q1).
- Q3: thousands are separated, as on the "This year" card; Polish does it only from five digits. Rejected: written as on the charts,
  which is harder to read in the largest number on the page.
- Q4: without a ride there is no total, as the card already says "Nothing in 2024.". Rejected: "0 km", which says it twice.
- Q5: no total for walks and runs, as that chart has no bars that add its sports together. Rejected: one for both cards. The field is
  in the answer both share, so it can come later without a change to the contract.

Found while reading the code (2026-12-27), with no choice left:

- "No ride" is null in the API, not 0: elsewhere on this chart 0 km is written for a week that is empty beside others that
  aren't.
- The equality with "Bike distance by year" and the "This year" card has one exception, there today between the bars and that
  chart: a ride dated in a later month of the current year than today's (stored just before travelling west over the end of
  a month) counts there at once, and on this card once the month begins. Accepted.
- Every existing case in `distance-chart.json` gets its total too, as the case files are read strictly.

## Open questions

None.

## Scope changes

To `project-scope.md`, when built:

- **Progress → Distance charts**, after the entry on the bars, a new one: "Bike distances" shows the distance of all rides together
  in the period or year shown, "All rides", in its header between the title and the switch (task 106). It counts the days of the bars, the first week or month whole,
  so 1 year can hold up to a month more. It is added up from exact metres and rounded once, so it can differ from the
  sum of the bars. A picked year's is its bar on "Bike distance by year". There is none without a ride in the days shown, and none
  for walks and runs.
- **Session tracking**, the "This year" card: thousands are separated "on this card only" becomes "on this card and in the total of
  'Bike distances'".
