---
task: 103
status: approved
---

# 103. Volume in kg on the volume chart

## Why

The volume chart draws a change in percent, so it never says how many kilograms were moved, and its box leaves out the reps:
on a rep ladder the line climbs while the box says "60 kg × 3 sets" every time (accepted at task 76, Q1). The owner wants
the kilograms on the lines, and the reps and the volume in the box (plan, task 103). This changes tasks 74 and 76
(`project-scope.md`, Progress → Volume chart).

## Today

- **The lines** show the change in percent since each line's first point in the period or year, so exercises of very
  different volumes share one axis.
- **The box**, tapped or hovered, has a row per exercise: its name, "60 kg × 3 sets" (the day's heaviest weight and the number
  of its sets with at least 1 rep) and the change. A date stands under the name when the point is earlier than the marked one.
- **The screen readers' table** has the columns Exercise, Date, Value ("60 kg × 3 sets") and Change.
- **The subtitle**: "Weight × reps, since the first day in the period. From all routines."
- **The API**, `GET /api/progress/volumes`, sends each point's `volume` (exact), `changePercent`, `topWeight` and
  `topWeightSets`. The volume is on no screen. The sets are read without an order, as none was needed.
- **The rule** (`VolumeChartRules`, C# only) works all of it out from the logged sets.
- The percent axis (`changeScale`) is shared with "Changes over time" on the Measures page.

## Behaviour

**The lines**

- A point is as high as the day's volume in kg: Σ weight × reps of all its logged sets, the same number as today's `volume`.
- The axis is in kg and starts at 0. Its labels have a thousands separator ("1,500 kg").
- Which days have a point, the periods, the years, and the colours and markers stay as they are.

**The box**

- Each row has two lines of text. First the name, the day's volume and the change in percent ("Back squat", "1,440 kg",
  "+33.3%"). Under it, what was lifted: "60 kg × 8 reps × 3 sets".
- When the sets of the heaviest weight had different reps, they are listed in the order done: "60 kg × 10, 8, 6 reps". A list
  too long for the box is cut with "…"; the table has it whole.
- Lighter sets aren't named, though the volume counts them. The subtitle says that it counts all the day's sets.
- A point earlier than the marked date has its date before what was lifted: "Dec 5 · 60 kg × 6 reps × 3 sets".
- The volume is written in whole kilograms.
- The box stays inside the drawing on a phone, with six lines and long names.

**The rest of the card**

- The screen readers' table has the columns Exercise, Date, Lifted, Volume and Change.
- The subtitle: "Weight × reps of all the day's sets, and the change since the first day shown. From all routines."; "Ciężar ×
  powtórzenia ze wszystkich serii dnia i zmiana od pierwszego pokazanego dnia. Ze wszystkich rutyn."

**For clients**: a point gets one optional field, the reps of each set done with the heaviest weight. Everything sent today
stays, so an open tab keeps its percentages. With an API that doesn't send the field yet, during a deploy, the box says
"60 kg × 3 sets", as today.

### Worked example

Back squat on one day: 60 kg × 10, 60 kg × 8, 60 kg × 0 (a failed attempt), 50 kg × 10. The heaviest weight's reps are 10 and 8,
and the volume is 600 + 480 + 0 + 500 = 1580 kg. The row says "1,580 kg" and "60 kg × 10, 8 reps": 1080 of the kilograms, the
other 500 being the lighter set's.

## Acceptance criteria

**The API**

- **AC-1** Given three sets of 60 kg × 8, then the point's reps are 8, 8, 8. _(domain case)_
- **AC-2** Given the worked example, then the reps are 10, 8, in the order done, without the failed attempt and the lighter set,
  and the volume is 1580. _(domain case)_
- **AC-3** Given two sessions on one date, both with the heaviest weight, then the reps of the earlier one come first. _(domain
  case; API test, with the later session saved first)_
- **AC-4** Given any point, then it has as many reps as `topWeightSets`, and its other values are today's. _(domain cases,
  unchanged but for the new field)_
- **AC-5** Given sets and exercises saved in a session, then the reps follow their places in it, an exercise done twice
  included. _(API test)_
- **AC-6** The contract is only added to: one optional field on a volume point. _(OpenAPI test; the document's diff)_

**The page**

- **AC-7** Given points, then each is drawn at its volume, and the axis runs from 0 to the first step above the highest, in kg,
  in both languages. _(web unit test)_
- **AC-8** Given a tap on a date with equal reps, then the row has the volume, the change and "60 kg × 8 reps × 3 sets", with the
  right words for 1 rep and 1 set, in both languages. _(web unit test)_
- **AC-9** Given different reps, then it has "60 kg × 10, 8, 6 reps", in both languages. _(web unit test)_
- **AC-10** Given a point earlier than the marked date, then its date stands before what was lifted; on the marked date there is
  none. _(web unit test)_
- **AC-11** Given a volume of 787.5 kg, then the box and the table say "788 kg"; a volume below 1 kg is "1 kg". _(web unit test)_
- **AC-12** Then the table has what was lifted, the volume and the change of every point, under headings of their own. _(web unit
  test)_
- **AC-13** Given an answer without the new field, then the row has "60 kg × 3 sets", the volume and the change; without the
  weight too, the volume and the change alone. _(web unit test)_
- **AC-14** Then the card has the subtitle above, in both languages. _(web unit test)_
- **AC-15** Then "Changes over time" still has its axis in percent, and the boxes and tables of the other charts are as they were.
  _(existing web unit tests, unchanged)_
- **AC-16** Given two exercises, when a date is tapped or hovered, then the box has the volume, what was lifted and the change;
  with six exercises, long names and earlier dates, it stays inside the drawing. In English and the light theme, and in Polish
  and the dark one, on an iPad-sized and a phone-sized viewport. _(end-to-end)_

## Out of scope

- How the volume and its change are worked out, and which exercises and days are on the chart.
- "Per side" in the box: an exercise done per side has its values as logged, as today, and the chart doesn't say so.
- Changing `volume`, `changePercent`, `topWeight` or `topWeightSets`: open tabs need them.
- The other charts, and the Measures page's percentages (task 107).

## Decisions

From the plan (2026-12-26):

- The lines show kilograms. The box and the table have what was lifted with its reps, the volume and the change in percent.
- The new field is optional and the existing ones stay.

Found while reading the code (2026-12-26), with no choice left:

- "In the order done" is the order the history shows: sessions by their start, then each exercise's and each set's place in
  the session. The API has to ask for it, as today it reads the sets in no order.
- A set of 0 reps at the heaviest weight isn't listed, as `topWeightSets` doesn't count it.

From the owner's answers (2026-12-26), all as recommended:

- Q1: one axis in kg. Accepted: the lines of light exercises lie low and look flat beside heavy ones; the box still has each
  line's change in percent, and turning a heavy exercise off gives the others the height. Rejected: a switch between kg and %
  (one more control in a header already full on a phone); an axis whose steps multiply (hard to read, and can't start at 0).
- Q2: different reps are listed in the order done, "60 kg × 10, 8, 6 reps", which also shows the number of sets. Rejected: the
  range (hides what each set was); the best set alone.
- Q3: lighter sets aren't named; the subtitle says that the volume counts all the day's sets. Rejected: "+ 2 lighter sets" (too
  wide for a phone).
- Q4: the axis starts at 0, so a line twice as high is twice the volume. Rejected: just under the lowest point.
- Q5: the volume is written in whole kg, halves up, at least "1 kg", with the language's thousands separator, on the axis too
  ("1,440 kg"; in Polish "1440 kg", as Polish writes one from five digits on). The API's value stays exact. Rejected: exact
  ("787.5 kg").
- Q6: a row of the box has two lines: the name, the volume and the change; under them the date, if earlier, and what was lifted.
  On one line the numbers alone need about 340 pixels, more than the drawing has on a phone. If six rows don't fit the
  drawing in the end-to-end test, this chart's drawing gets higher. Rejected: what was lifted first, the volume under it.

## Open questions

None.

## Scope changes

To `project-scope.md`, **Progress → Volume chart**, when built:

- The lines show each day's volume in kg, on an axis from 0. Accepted: the lines of light exercises lie low and look flat.
- The box has the volume in whole kg, the change in percent since the line's first point (rounded as now), and what was lifted:
  the heaviest weight with its reps and sets, or the reps of each set when they differ. Lighter sets are counted, not named.
- "Accepted: the reps don't show, …" (task 76) goes.
