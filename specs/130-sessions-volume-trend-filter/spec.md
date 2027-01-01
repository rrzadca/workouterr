---
task: 130
status: approved
---

# 130. Trend and training filter on the sessions volume chart

## Why

"Sessions volume" (task 129, 2027-01-01) shows the weight lifted in each session, a line for each training plan. When a plan's routines lift different weights its line goes up and down, so it is hard to see
whether the owner lifts more than before. The owner asked on 2027-01-01 for a trend line, and for a select that filters the training plans, with all of them shown while none is picked.

## Today

- **The chart** (`SessionsVolumeCard`, `GET /api/progress/session-volumes`) has a line for each plan with a session in the days shown, usually one. A point is a day's weight lifted, exact, with the
  routine done. Periods: 3 months (at first), 1 year, or a picked year. The answer gives each line its plan's ID, current name and whether it is archived.
- **Trends** (task 93) are on three other charts. `TrendRules.Fit` works the line out in C#; each chart rounds its own ends. The shared card (`ChartCard`) takes one trend, and names it last in the legend.
- **The header** has the periods' switch and, beside it, the select of years. radinf-ui's select picks one value, not several.
- **The demo** has one plan, with 12 sessions in the last 26 days.

## Behaviour

**The trend**

- Each plan's line has a trend: a dashed straight line in the line's colour, the one that fits its points best, spaced by days.
- It needs three points on that line, runs from its first point to its last, and is no forecast.
- It is of the period or year shown: another one gives another trend.
- The legend names it after the lines: "Trend", or "Trend: Winter" for each when more than one plan is shown.
- The box doesn't have it. Screen readers get a sentence for each before the table: "Trend: from 4,310 kg to 4,870 kg.", with the plan's name when more than one is shown.
- A trend that falls below 0 kg is cut where it reaches 0, and its sentence says 0 kg.

**The filter**

- A select, "Training plan" ("Plan treningowy"), stands in the card's header, before the periods and the years. It opens on "All plans" ("Wszystkie plany"), which shows every plan's line, as today.
- Under that it lists the plans with a point in the period or year shown, by name, as the legend writes them: "Winter (archived)".
- With a plan picked, only its line and its trend are shown, in the drawing, the legend, the box and the table. It keeps the colour and marker it has among all of them.
- The pick stays when the period or year changes. With nothing of that plan there, the card says "Nothing in this period." or "Nothing in 2026.", and the select still names it.
- "All plans" brings every line back. The pick is forgotten on leaving the page, like the period.
- A pick shows at once, without loading, and closes an open box.
- With one plan the select is there too, though picking it changes nothing.

## Acceptance criteria

**The trend's values**

- **AC-1** Given a plan's line with three points or more, unevenly spaced in time, then its trend is the best straight line by days, with ends on its first and last dates, in whole kg, halves away from
  zero. _(domain case)_
- **AC-2** Given one or two points, then there is no trend. _(domain case)_
- **AC-3** Given two plans, one with three points and one with two, then only the first has a trend, from its own points alone. _(domain case)_
- **AC-4** Given a steep fall, then the trend's end can be below 0. _(domain case)_

**The API**

- **AC-5** Given a period, and given a year, then each line's trend is of its points in those days only. _(API test)_
- **AC-6** Given the answer, then all it had before this task is unchanged. _(API test: the existing ones pass as they are)_
- **AC-7** The OpenAPI document only gains the line's optional trend. _(contract diff, and `check-openapi.sh`)_

**The card**

- **AC-8** Given one plan with a trend, then the legend ends with "Trend", dashed in the line's colour, and the sentence has both ends, in English and Polish number formats. _(web unit test)_
- **AC-9** Given two plans with trends, then each is named with its plan, in the legend and in its sentence. _(web unit test)_
- **AC-10** Given a trend that ends below 0, then it is drawn to its real end, cut by the axis, and its sentence says 0 kg. _(web unit test)_
- **AC-11** Given the card, then the select has "All plans" first and picked, then the plans of the legend, in its order, and every line is shown. _(web unit test)_
- **AC-12** Given a picked plan, then the drawing, the legend, the box and the table have only it and its trend, with the look it had, and no request is made; "All plans" brings every line back.
  _(web unit test)_
- **AC-13** Given a picked plan, when another period or year with its sessions is shown, then it is still the only one. _(web unit test)_
- **AC-14** Given a picked plan with nothing in the period, and in the year, then the card says so and the select still names it. _(web unit test)_
- **AC-15** Given an answer from an API without trends, then there is none, and the lines and the select work. _(web unit test)_
- **AC-16** Given the charts with one trend or none, then their tests pass unchanged. _(web unit tests, end-to-end)_

**Together**

- **AC-17** Given two plans with three sessions each, when the user picks one, then its line alone, its box and its trend's sentence are shown; when they pick "All plans", then both are back.
  _(end-to-end)_
- **AC-18** Given plans with names of 100 characters, on an iPad both ways up and on a phone, in Polish, then the header's controls stay inside the card and nothing scrolls sideways. _(end-to-end)_
- **AC-19** Given a demo account, then the chart has a trend, and the select lists its plan. _(end-to-end)_

## Out of scope

- A trend or a filter on "Exercises volume".
- Filtering by routine, and sessions outside any plan, which stay off the chart.
- Remembering the pick between visits.
- The trend as a number, such as kg a month or a percentage.

## Decisions

From the plan (2027-01-01): nothing picked shows everything; the trend is of what is shown, and follows the rules of task 93.

From the owner's answers (2027-01-01):

- Q1: the select picks a **training plan**. Rejected: a routine, which the plan and this spec's first draft recommended. Accepted with it: with one plan in the period the select changes nothing; and the trend
  mixes the plan's routines, so over few sessions it depends on which comes first and last (12 sessions of A and B in turn, evenly spaced, never heavier, the heavier A first, give a trend that falls by 23% of the
  difference between them).
- Q2: one plan at a time, as radinf-ui's select does it. Rejected: several.
- Q3: with none picked every plan has its line; with one picked, only its line is shown. The select lists the plans with a point in the period or year shown, and the picked one, as recommended. Rejected:
  every plan that ever had one.
- Q4: the pick stays when the new period has nothing of it, and the card says so. Rejected: going back to all.
- Q5: one trend for each plan's line, in its colour. Rejected: one through all the points; none with several plans.
- Q6: the trend's ends are in whole kg, as it is an estimate. Rejected: two decimals.
- Q7: the select stands in the header with the periods and the years. Rejected: a line of its own.

Following from Q1, with no real alternative (2027-01-01):

- The browser filters, not the API: the answer already has every plan's line by its ID, each with its own trend. So a pick needs no request, and the API gains only the trends.
- The select says "Training plan" and "All plans", the app's word for what it lists, rather than "trainings".
- A picked plan keeps its look, so its line doesn't change colour when the others go.
- Two plans with the same name read the same in the select, as in the legend today.

Found while reading the code (2027-01-01), with no real alternative:

- An end below 0 follows "Bike distance by year" (task 93, Q10): cut by the axis, so the line keeps its slope, and written as 0.
- Not a small task by `specs/README.md`, as it changes the API, so a `plan.md` follows. No migration: every value is stored.

## Open questions

None.

## Scope changes

To apply to `project-scope.md` when built:

- **Progress → Trend**: four charts have one, "Sessions volume" too; there it is one for each plan's line, named with the plan when there are several; its ends in whole kg; one below 0 kg is cut at 0.
- **Progress → Sessions volume**: the trend, and that it mixes the plan's routines (accepted); the select of a training plan, what it lists, that the pick stays, and that a picked plan keeps its look.
- In `docs/design/README.md`, the charts' entry: the trend of the sessions volume, and its select of a training plan beside the one of years.
