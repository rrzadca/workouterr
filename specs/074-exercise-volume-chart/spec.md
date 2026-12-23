---
task: 74
status: approved
---

# 74. Volume chart of the chosen exercises

## Why

The Progress page answers one question at a time: pick an exercise, see its bars. Whether the squat moves while the
bench stands still takes going back and forth. This task puts the exercises the user cares about on one chart, a line
each, drawn as on the Measures page (tasks 72 and 73), and makes that drawing one any page can use: task 75 needs it for
distances.

## Today

- **The page** (`/progress`): a select of every exercise used in a session; a bar chart of the chosen one, a bar per
  session (WEIGHT + REPS switches between the top set and the volume); a card with its best record and, for WEIGHT +
  REPS, the best weight for each rep count; a "Personal records" card with every exercise's best record.
- **The API**: `GET /api/progress/exercises/{id}` answers one exercise's points and records, `GET /api/progress/records`
  every best record. The volume is Σ weight × reps of the session's logged sets, for WEIGHT + REPS only. A session
  whose sets all have 0 reps has no point; one at 0 kg (a weighted pull-up without added weight) has a volume of 0.
- **The exercise**: nothing says which ones the user wants to follow. The editor sends the whole exercise; a field added
  later (the Strava exercise type) keeps its stored value when an older client leaves it out.
- **The Measures chart**: five fixed lines (`chart-lines.ts`, `BodyChartResponse`), the change in % since the first value
  in the period, 3 months / 1 year / All, a line of names, a box at the tapped date, a table for screen readers. It lives
  in `measures/` and is the only file that imports ECharts, loaded apart from the first load.
- **Demo accounts**: 12 sessions over four weeks, two routines in turn, six WEIGHT + REPS exercises with six sessions
  each.

## Behaviour

**The option**

- The exercise editor has a switch, "Show in progress" ("Pokazuj w postępach"), with a line saying what it does. It is off
  for every existing and new exercise, and can be changed at any time, on an archived exercise too.
- It is there only while the exercise tracks WEIGHT + REPS. Changing the metrics of an unused exercise to another
  kind turns it off.
- At most 6 exercises can have it on. Turning on a seventh is refused when saving, with a message in the form that
  says so; nothing typed is lost.

**The chart**

- The page has two cards: the chart, titled "Volume" ("Objętość"), and "Personal records" as today. The select, the bars,
  the top set and the table of rep counts go.
- A line for each exercise with the option on, by name, from every routine, swaps and extras included. An archived one
  keeps its line, named "(archived)".
- A point is a day with the exercise: its volume in the finished sessions that started on that local date.
- The axis shows the change in % since the line's first point in the period. A day whose volume is 0 kg has no
  point.
- The period's switch offers 3 months, 1 year and All, and opens on 3 months. A period starts on the same Monday as on the
  Measures page.
- One line of markers and names under the drawing is the legend, always of every chosen exercise. Colour is never the
  only difference between lines: each has its own marker.
- A tap marks the nearest date with a point and opens the box: each started line's last volume up to it
  ("1125 kg"), its change, and its own date when earlier. A second tap or another period closes it.
- Screen readers get a table of every point instead of the drawing.

**Little or no data**

- No exercise with the option on: the card says how to choose some and links to Exercises. There is no switch and no
  legend.
- Exercises chosen but no point in the period: the card says so, with the switch and the legend.
- One point is a marker at 0%.
- The chart and the records load on their own: if one fails, it says so with "Try again" and the other still shows. A
  drawing that can't be loaded says so, as on Measures.

**Around it**

- An edit or a delete in History, or a changed option, shows when the page is next opened.
- The export has the option on each exercise.
- A new demo shows four lines. Other new accounts start with none.
- The Measures page looks and works as before.

### Worked example

Back squat in the demo, three sets a session, on a 6 / 8 / 10 ladder:

| Session | Sets           | Volume, kg | Change |
| ------: | -------------- | ---------: | -----: |
|       1 | 3 × 6 @ 60     |       1080 |   0.0% |
|       2 | 3 × 8 @ 60     |       1440 | +33.3% |
|       3 | 3 × 10 @ 60    |       1800 | +66.7% |
|       4 | 3 × 6 @ 62.5   |       1125 |  +4.2% |
|       5 | 3 × 8 @ 62.5   |       1500 | +38.9% |
|       6 | 3 × 10 @ 62.5  |       1875 | +73.6% |

The drop at session 4 is not a setback: on a rep ladder the volume climbs with the reps and falls each time the weight
goes up. Every exercise on a ladder gives such a saw, and what shows progress is that each peak is higher than the last.

## Acceptance criteria

**The points** (hand-computed cases)

- **AC-1** Given several days, then each point has its volume, exact, and its change since the first: the worked example.
  _(domain case)_
- **AC-2** Given an exercise twice in one session, or two sessions on one date, then that date has one point over all
  their logged sets. _(domain case)_
- **AC-3** Given a failed attempt (0 reps) or a set not logged, then it adds nothing. _(domain case)_
- **AC-4** Given a day whose volume is 0, the first one included, then it has no point, and the change starts from the
  first volume above 0. _(domain case)_
- **AC-5** Given one day, then one point at 0%; given none, no point. _(domain case)_
- **AC-6** Given a change halfway between two tenths, up or down, then it is rounded away from zero to one decimal.
  _(domain case)_

**The option, API**

- **AC-7** Given a WEIGHT + REPS exercise, when it is created or updated with the option on, then every answer with the
  exercise says so, and off again after turning it off. _(API test)_
- **AC-8** Given the option on, when a request leaves the field out, then it stays on; if that request also changes the
  metrics to another kind, it goes off and the request still succeeds. _(API test)_
- **AC-9** Given another kind of metrics, when the option is sent on, then the answer is a 400 naming the field. _(API
  test)_
- **AC-10** Given 6 exercises with it on, archived ones included, when a seventh is turned on, by create or update, then
  the answer is a 400 naming the field and nothing is saved; saving one of the 6 again works; another user's don't count.
  _(API test)_
- **AC-11** Given the migration, then existing exercises have it off. The contract is only added to. _(API test, OpenAPI
  check)_
- **AC-12** Given an export, then each exercise has the option. _(API test)_

**The points, API**

- **AC-13** Given exercises with and without the option, then only those with it have a line, one without points
  included, archived ones marked. _(API test)_
- **AC-14** Given a session in progress, then it adds no point; given one from another routine, a swap or an extra, then
  it does. _(API test)_
- **AC-15** Given 3 months or 1 year, then a session on the period's first Monday is in and one on the Sunday before is
  out, by its own local date, near midnight too; the change starts from the first point inside. "All" has every one.
  _(API test)_
- **AC-16** Given an edited or deleted session, then the next answer follows it. _(API test)_
- **AC-17** Given an unknown period or no date, then a 400; no login, a 401; another user's exercises never show. _(API
  test)_
- **AC-18** `GET /api/progress/exercises/{id}` answers as before. _(today's API tests, unchanged)_

**The editor**

- **AC-19** Given each kind of metrics, then the switch shows for WEIGHT + REPS only, with the stored value, and is sent
  off for the others. _(web unit test)_
- **AC-20** Given a refused seventh, then the form says how many can be on and keeps what was typed. _(web unit test)_

**The page**

- **AC-21** Given several lines, then the legend names each with its own colour and marker, and there is no select and no
  list of values. _(web unit test)_
- **AC-22** Given a tap, then the box has each started line's volume, change, and own date when earlier; it closes as on
  Measures. _(web unit test)_
- **AC-23** Given no chosen exercise, none with a point in the period, or a single point, then the card shows what
  Behaviour says for each. _(web unit test)_
- **AC-24** Given a failed chart or failed records, then the other still shows and "Try again" asks only for the failed
  one. _(web unit test)_
- **AC-25** The table for screen readers has every point; the drawing and the box are hidden from them. _(web unit test)_
- **AC-26** Given 6 lines with long Polish names on a phone, then the whole box stays inside the card. _(end-to-end)_

**The shared drawing**

- **AC-27** The Measures tests pass with unchanged expectations; only imports and set-up may differ. _(web unit and
  end-to-end tests)_
- **AC-28** One file imports ECharts, outside `measures/` and in a deferred block; the first load stays within its budget
  and holds no chart code. _(the build's budget and file list)_

**Demo and whole flow**

- **AC-29** Given a new demo, in either language, then its chart has the four lines, six points each. _(API test)_
- **AC-30** Given a user with finished sessions of two exercises, when they turn the option on for both, then they see two
  lines, and the real volumes after a tap; when they turn one off, its line is gone: in English and the light theme, and in
  Polish and the dark one, on an iPad-sized and a phone-sized viewport. _(end-to-end)_
- **AC-31** The lines can be told apart in both themes. _(manual check: judged by eye)_

## Out of scope

- A chart for REPS, TIME and WEIGHT + TIME exercises; their best records stay in the list.
- Turning the option on from the Progress page or the exercise list.
- Hiding a line by tapping its name; remembering the period.
- Removing `GET /api/progress/exercises/{id}`: older clients use it.
- Distances: task 75.
- The legal texts and `legalVersion`: a display option on the user's own exercise is no new kind of data.

## Decisions

- 2026-12-23 (the plan): an option on the exercise in place of the select; one chart of volumes, a line each, drawn as on
  Measures; the option is a new column, off for existing exercises, optional in the API, kept when left out, and exported.
- 2026-12-23 (the plan): the points come from a new endpoint, worked out in C# from exact decimals; the volume is today's
  (Σ weight × reps of the logged sets, as logged: per side counted once, added weight only).
- 2026-12-23 (the plan): the drawing takes any lines, moves out of `measures/`, and stays the only file with ECharts.
- 2026-12-23, Q1: only WEIGHT + REPS exercises can have the option, as only they have a volume. Rejected: a volume for
  every kind (reps, seconds and kg × seconds under one title).
- 2026-12-23, Q2: the axis is the change in % since the first point in the period; the kg are in the box. Accepted: an
  unusually light first session lifts the whole line. Rejected: kg, where the heaviest exercise flattens the others.
- 2026-12-23, Q3: a day with a volume of 0 kg has no point, wherever it falls. A set without added weight isn't "no work",
  so −100% would mislead. Rejected: leaving out only the ones before the first volume above 0.
- 2026-12-23, Q4: a point is a day; two sessions on one date are added up. Rejected: a week's total (the current week
  would look like a drop until it ends).
- 2026-12-23, Q5: at most 6 exercises, enforced by the API. The colours and markers are the five of Measures plus a violet
  star, `#944dd3` in the light theme and `#b974fd` in the dark one. Every pair passes a calculated check for normal vision
  and the two common red-green colour blindnesses, with a contrast of at least 3:1; the rare blue-yellow one needs the
  markers. They go by position in the list by name, so adding or renaming an exercise can move the others' colours.
  Rejected: 8 (no set that passes in the dark theme was found, and the box would need a much taller drawing); a stored
  colour per exercise.
- 2026-12-23, Q6: an archived exercise with the option on keeps its line, marked "(archived)", counts towards the 6 and is
  turned off in its editor. Rejected: hidden until restored (restoring could go past the limit).
- 2026-12-23, Q7: the top set bars and the chosen exercise's records, with the table of best weights per rep count, leave
  the page. Accepted: the history of the top set, a clearer sign of progress on a rep ladder than the volume, shows
  nowhere. The API still answers both, so they can come back. Rejected: keeping them under the new chart.
- 2026-12-23, Q8: with nothing chosen, a message with a link to Exercises. Rejected: turning the option on for each user's
  most used exercises in the migration (a choice nobody made).
- 2026-12-23, Q9: the demo has it on for the back squat, barbell row, Romanian deadlift and overhead press: two per
  routine, with different ladders. Rejected: all six (the squat's and the bench press's lines would almost overlap).

## Open questions

None.

## Scope changes

Applied when built.

**`project-scope.md`**

- **Exercises**: the option: what it does, WEIGHT + REPS only, the limit, archived ones, kept when left out.
- **Progress**: "Per-exercise progress over time" becomes the volume chart: its lines, points, change, periods, box and
  empty states. The rep-max table and the chosen exercise's records leave the page; the rules of the records list stay.
- **Accounts → Demo accounts**: four of the demo's exercises are on the chart. **Export**: the option is on each exercise.
- **Tech stack → Charts**: the Progress page uses the same ECharts component; "The progress page's bars stay plain HTML"
  goes.

**`docs/design/README.md`**: under Differences, the Progress page's select, bars and exercise records are replaced by the
chart. Feature notes: `web/CLAUDE.md` (Progress), `api/CLAUDE.md` (Progress, Exercise link), the Exercises, Measures and
Demo `CLAUDE.md` files.
