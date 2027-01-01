---
task: 129
status: approved
---

# 129. Sessions volume chart

## Why

The Progress page shows the volume of up to six chosen exercises, but not how much a whole training lifted. That number exists already: each session's details
show it as "Weight lifted" (task 121). The owner wants to see it over time, as one line for the sessions of a training plan. With two volume charts on the page,
the old one also needs a name that says whose volume it is.

## Today

- **The "Volume" chart** (`VolumeCard`, `GET /api/progress/volumes`) has a line for each exercise with "Show in progress". A point is a day's volume. The box gives the
  volume in whole kg, the change since the first point shown, and what was lifted. It opens on 3 months, with 1 year and a select of years beside it.
- **The page's order**: fitness and form, volume, bike distances, bike distance by year, walking and running distances. The cards load, fail and retry apart.
- **The weight lifted** is Σ weight × reps of a session's logged sets. WEIGHT + TIME, REPS and TIME sets add nothing; per side and added weight count as logged. It is
  written in three places: the history's list (in SQL), the session's answer (in memory) and the Strava description. The details dialog writes it exactly
  ("4520.5 kg"), and leaves the line out when it is 0.
- **Sessions and plans**: a session done for a plan keeps the plan's entry (`PlanEntryId`), which leads to the plan, and a copy of the plan's name from that day. A session
  of a routine outside the active plan has neither. Entries taken out of a plan are kept, so their sessions still lead to it. Plans are never deleted, only archived.
- **The shared chart** (`ChartCard`) has one point for a line on a date, and a place under each row of the box for a line of text (`detail`).
- **Tests that find the card by "Volume"**: `progress.spec.ts` (unit), and `progress.spec.ts` and `demo.spec.ts` in `web/e2e/`. The end-to-end ones match a part of
  the name, so "Volume" would find both new cards.

## Behaviour

**The old chart**

- Its title is "Exercises volume" ("Objętość ćwiczeń"). Nothing else about it changes.

**The new chart**, "Sessions volume" ("Objętość treningów")

- It stands right above "Exercises volume".
- It has one line for each training plan with a session in the period or year shown, usually one. The plan's routines are all on that line, in the order done: a plan
  of A and B gives A, B, A, B.
- A point is the weight lifted in a session. The axis is in kg, from 0.
- Every exercise counts, also those without "Show in progress", swaps and extras.
- A session outside any plan isn't on the chart, and neither is one in progress, or one that lifted nothing.
- A session counts on the local date it started on, in its own time zone.
- A plan has its current name, also for sessions from before it was renamed, and an archived one says so: "Winter (archived)".
- The lines are by name, each with the look of its place in that list, as on the exercises chart.
- It opens on 3 months, with 1 year and the select of years. Its choice is its own, forgotten on leaving the page.
- A tap or a hover marks the nearest date and opens the box: the plan, the weight lifted, and under them the routine done that day. The weight is written
  exactly, as in the session's details: "4,520.5 kg". A plan whose last session was earlier shows that session with its date.
- Screen readers get a table with the plan, the date, the routine and the weight lifted.
- Nothing in the period or year: the card stays and says so, as the other charts do. Nothing ever: the card isn't shown.
- When it can't be loaded, the card says so and offers "Try again"; the other cards work.
- An edited or deleted session shows the next time the page opens.

## Acceptance criteria

**The old chart**

- **AC-1** Given the Progress page, then the exercises' card is titled "Exercises volume", in Polish "Objętość ćwiczeń", and its other tests pass unchanged but for the
  title. _(web unit test, end-to-end)_

**The points**

- **AC-2** Given a plan's sessions of several routines, then they are one line, oldest first, each point with the exact weight lifted and its routine. _(domain case)_
- **AC-3** Given sessions of two plans, then each plan has its own line. _(domain case)_
- **AC-4** Given a session whose weight lifted is 0, then it has no point; given a plan with only such sessions, then it has no line. _(domain case)_
- **AC-5** Given sets of every kind of exercise, logged and not, then only logged sets with both a weight and reps count, and weights with decimals add up exactly.
  _(domain case)_
- **AC-6** Given two sessions of one plan on one day, which the owner doesn't expect, then they are one point with their sum and both routines. _(domain case)_

**The API**

- **AC-7** Given a finished session with an exercise not shown in progress, a swap and an extra, then its point equals the `weightLifted` that the history's list and the session's own
  answer give. _(API test)_
- **AC-8** Given a session in progress, and a finished one outside any plan, then neither is on the chart. _(API test)_
- **AC-9** Given a session near midnight, then it counts on the date of its own time zone, for the first day of a period and for both ends of a picked year.
  _(API test)_
- **AC-10** Given a picked year, then only its sessions are answered. _(API test)_
- **AC-11** Given a renamed plan, then its line has the current name; given an archived one, then its line is there and marked as archived; given an entry taken out of the
  plan, then its sessions are still on the plan's line. _(API test)_
- **AC-12** Given another user's sessions, then none is answered; without a login the answer is 401. _(API test)_
- **AC-13** Given an unknown period, both a period and a year, neither, or no date, then the answer is the same 400 as the exercises chart's. _(API test)_
- **AC-14** Given an edited or deleted session, then the next answer follows it. _(API test)_
- **AC-15** Given plan sessions with weight, but none in the period, then the answer has no line and says that there are some; given none ever, that there are none.
  _(API test)_
- **AC-16** The OpenAPI document only gains the new endpoint and its types. _(contract diff, and `check-openapi.sh`)_

**The card**

- **AC-17** Given lines, then the legend has the plans by name in the language on screen, each with its look, and "(archived)" where due. _(web unit test)_
- **AC-18** Given a marked date, then the box has each plan's weight lifted and routine, with its own date when earlier, in English and Polish number formats; the
  table has the same values. _(web unit test)_
- **AC-19** Given the card, then it asks for 3 months first, and for 1 year or a year once picked; nothing there shows the period's or the year's message. _(web unit test)_
- **AC-20** Given no plan session with weight ever, then there is no card; given a failed load, then the card says so, "Try again" asks again, and the other cards
  stay. _(web unit test)_

**Together**

- **AC-21** Given a user finishes a session of their plan in the app, when they open the charts and tap the last date, then the box shows the same weight as the session's
  details. _(end-to-end)_
- **AC-22** Given two plans with long names, on an iPad both ways up and on a phone, then the box stays inside the card and nothing scrolls sideways. _(end-to-end)_
- **AC-23** Given a demo account, then "Sessions volume" has one line, its plan's, with a point for each of its sessions. _(API test, end-to-end)_

## Out of scope

- Any change to `/api/progress/volumes` or to what the exercises chart shows.
- A trend line, and a total in the card's header.
- Opening a session from its point on the chart.
- Choosing which plans are shown.

## Decisions

From the plan (2027-01-01): the two titles in both languages; the weight lifted follows the rule the history uses; every exercise counts; the axis is in kg from 0; weights are
computed exactly, in C#; the endpoint is an addition.

From the owner's first review (2027-01-01):

- A line is a **training plan**, with the sessions of all its routines on it. Rejected: a line for each routine, which the plan and this spec's first draft recommended.
  Accepted with it: when a plan's routines lift very different weights, the line goes up and down between them.
- A point is one session: a plan never has two on one day. The app doesn't prevent it, so if it ever happens they are added up (AC-6), as the shared chart has one
  point for a line on a date.

From the owner's answers (2027-01-01), all as recommended:

- Q1: every plan with a session in the period has a line, so a change of plan doesn't empty the chart. Rejected: only the active plan.
- Q2: sessions outside any plan are left out, as the chart is about training plans. Rejected: a line of their own, which would join unrelated sessions.
- Q3: the box has the weight lifted and the routine done that day, without the change in percent the task recommended: on a line of several routines it would
  often compare a leg day with an arm day. Rejected: the change, alone or beside the routine.
- Q4: the periods are the exercises chart's, 3 months at first, as the two are read together. Rejected: 1 year at first.
- Q5: the card stands right above "Exercises volume", the whole before its parts. Rejected: below it.
- Q6: without any plan session with weight there is no card, as with the distance and fitness charts. Rejected: a card with a message.

Found while reading the code (2027-01-01), with no real alternative:

- A plan is found through the session's plan entry and shown under its current name. Grouping by the name stored in each session would split a renamed plan in two.
- With more than six plans in one period the looks repeat, as on the exercises chart. Nothing is left out. It would take seven plans within a year.
- Not a small task by `specs/README.md`, as it changes the API, so a `plan.md` follows. No migration: every value is stored.

## Open questions

None.

## Scope changes

To apply to `project-scope.md` when built:

- **Progress → Picking a year**: "the volume, bike distances, …" becomes "the two volume charts, bike distances, …".
- **Progress → Volume chart**: renamed "Exercises volume" (task 129, 2027-01-01), otherwise unchanged.
- **Progress**, a new entry above it, "Sessions volume" (task 129): a line for each training plan, a point for each of its sessions with the weight lifted by the rule of the
  session's details, every exercise counted; sessions outside a plan left out; current names and archived plans; the periods; the box with the routine and no change in percent; and when the card isn't shown.
- **Distance charts**: "under the volume chart" becomes "under the volume charts".
- In `docs/design/README.md`, the Progress page's entry names both volume charts.
