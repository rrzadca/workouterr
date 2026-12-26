---
task: 96
status: approved
---

# 96. "All" in place of the year on "Fitness, fatigue and form" and "Volume"

## Why

These two charts are for the last weeks and months, and the select with the calendar years (task 92) gives them a choice the
owner doesn't want there (plan, task 96). In its place they get the period "All", so older training can still be seen on them
(the owner, 2026-12-26). The two charts of distances keep the select. This takes back part of task 92, and of task 76, which
removed "All" (`project-scope.md`, Progress).

## Today

| Chart                         | Periods                      | Select of years |
| ----------------------------- | ---------------------------- | --------------- |
| Fitness, fatigue and form     | 3 months (at first), 1 year  | yes             |
| Volume                        | 3 months (at first), 1 year  | yes             |
| Bike distances                | 3 months, 1 year (at first)  | yes             |
| Bike distance by year         | none, whole history          | no              |
| Walking and running distances | 3 months, 1 year (at first)  | yes             |

- **The page** asks once for the list of years and gives it to the four cards. The shared card (`ChartCard`) shows the select
  only when it gets years, so without them the header has the switch alone, as on the Measures page.
- **For a picked year** the two cards do more: they say "Nothing in 2024." when it is empty, and the fitness card stays on the
  page without a single day. For a period, no day means that there was never any training, and the card isn't shown.
- **The API**: `GET /api/progress/fitness` and `/volumes` take a `period` or a `year`. The period can already be `ALL`, kept for old
  tabs and covered by API tests, and the word is translated: "All", "Wszystko".

## Behaviour

- "Fitness, fatigue and form" and "Volume" have the switch alone: 3 months, 1 year and All, in this order. They still open on
  3 months. No select, however far back the history goes.
- **All on the fitness chart** has a point for every day from the first load ever to today. A day has the same numbers in every
  period.
- **All on "Volume"** has every day an exercise was done. As in every period, a line's change in % is since its first point
  shown, so on All since the first one ever.
- "Volume" without anything in the period says "Nothing in this period.", with its legend and switch.
- The fitness card isn't shown to a user without any load ever, as today. For one who last trained long ago it is, near 0.
- "Bike distances" and "Walking and running distances" work as today, with 3 months, 1 year, their select and
  "Nothing in 2024.".
- The headers stay whole on a phone, in both languages.

**For clients**: nothing changes. The API still takes a `year` for both charts, so a tab left open works on.

## Acceptance criteria

- **AC-1** Given years from 2024 to 2026, when the Progress page opens, then only the two distance cards have the select, with
  "Year", 2026, 2025 and 2024. _(web unit test)_
- **AC-2** Given the same page, then the fitness and volume cards offer "3 months", "1 year" and "All" ("3 miesiące", "1 rok",
  "Wszystko"), with "3 months" chosen and asked for, and the distance cards only the first two. _(web unit test)_
- **AC-8** Given the fitness or volume card, when All is picked, then that card alone asks for `ALL`, and the old lines stay until
  the answer. _(web unit test)_
- **AC-3** Given chosen exercises without a point in the period, then the volume card says "Nothing in this period.", with its
  switch and legend. _(web unit test)_
- **AC-4** Given an answer without a day, then the fitness card isn't there and leaves no gap. _(web unit test)_
- **AC-5** Given a distance card, when a year is picked, then it shows that year, says when it is empty, and goes back to its
  period, as today. _(web unit test)_
- **AC-6** Given training two years ago and this year, then the fitness and volume cards have no select, 1 year doesn't show the
  older training and All does, their headers are whole, and the distance cards still show each year. In English and the light
  theme, and in Polish and the dark one, on an iPad-sized and a phone-sized viewport. _(end-to-end)_
- **AC-7** Given a demo, then its walking and running chart still offers its years. _(end-to-end)_

## Out of scope

- Removing `year` from the two endpoints. It costs nothing to keep, and older tabs send it. The API's tests for it stay.
- The list of years. It still starts at the oldest activity of any kind, gym sessions too, so someone who lifted for years
  before their first ride can pick years that are empty on both distance charts. The card then says so.
- The select, periods and first period of every other chart.
- Merging points on a long history. Several years of days can look crowded, as on "Changes over time".

## Decisions

From the plan (2026-12-26):

- Both charts lose the select, the distance charts keep it, and only the web app changes.

From the owner's answer (2026-12-26):

- Q1: both charts get "All" back, so training older than a year can be seen on them. Rejected: leaving it on neither, as the
  plan recommended.

Found while reading the code (2026-12-26), with no choice left:

- The API needs no change: it answers `ALL` for both charts.
- The screen readers' table of the fitness chart keeps every Sunday, so All has about 52 rows a year for each of its three lines.
- No text goes away: "Year" and "Nothing in 2024." are still used by the distance charts.

## Open questions

None.

## Scope changes

To apply to `project-scope.md` when built:

- **Progress → Picking a year**: only the bike distances and the walking and running charts have the select (since task 96); the
  fitness and volume charts have "All" in its place. "On the fitness and distance charts the current one ends today" becomes the
  distance charts alone.
- **Progress → Fitness, fatigue and form**: 3 months (at first), 1 year and All (since task 96), without the picked year and its
  January 1; the screen readers' table ends today.
- **Progress → Volume chart**: 3 months (at first), 1 year and All (back since task 96); the change is since the first point in the
  period; in the "All" entry the fitness and volume charts join the exceptions; no "or year" in the last bullet.

## Plan

A small task: the web app only, with no change to the API, its contract or the database.

**Approach.** The two cards stop using `ChartChoice` and hold a plain `period` signal, and keep their last answer with a
`linkedSignal`, exactly as `FtpCard` does. Like it, they give `ChartCard` their own `periods`, with `ALL`. `ChartChoice` and `lastAnswerOf` stay as they are, for `DistanceCard`. Rejected:
adding `ALL` to `usualPeriods`, which would put it on the distance charts too; and only no longer passing `years` to the two cards. It is a two-line change, but leaves code for a picked year that nothing can
reach.

**Changes** (under `web/projects/workouterr/src/app/features/`)

- `progress/fitness-card/` and `progress/volume-card/` (`.ts`, `.html`): `period` in place of `choice`, and `periods`; the `years` input,
  `shownYear`, `emptyPeriod` and the bindings of `year` and `yearPicked` go. `FitnessCard.isShown` is only "no answer yet, or
  some day".
- `progress/progress.html`, `progress.ts`: `years` goes to the two distance cards alone; its comment follows.
- `progress/chart-choice.ts`: only its comment, which says that every card has one.
- `charts/`: only the comment of `chart-periods.ts`, on which charts have `ALL`. `ChartCard` already takes `periods`, and has no
  select without years.
- Notes: `web/CLAUDE.md` (Progress), `charts/CLAUDE.md`, `docs/design/README.md` (the charts with the select).

**Tests**, changed first and seen failing, except the guards:

| Criterion | Test | Where |
| --------- | ---- | ----- |
| AC-1 | "offers the same years on every chart but the yearly one…", now on the two distance cards; the count of selects after a new day, 4 → 2 | `progress.spec.ts` |
| AC-2, AC-8 | The names of the periods, the first request (guard) and a request for All | `progress.spec.ts`, `fitness-card.spec.ts`, `volume-card.spec.ts`; `distance-card.spec.ts` (guard) |
| AC-3 | "says so when no chosen exercise has a point…" (guard) | `volume-card.spec.ts` |
| AC-4 | "isn't there without any load…" (guard) | `fitness-card.spec.ts` |
| AC-5 | "asks for a picked year…" (guard); "changes the year of one card only" picks on a distance card in place of "Volume" | `distance-card.spec.ts`, `progress.spec.ts` |
| AC-6 | "shows a picked year on each chart", split: All on two cards, each year on the other two | `e2e/progress.spec.ts` |
| AC-7 | "the demo charts its lifts, its rides…" (guard) | `e2e/demo.spec.ts` |

The tests of a picked year go from `fitness-card.spec.ts` and `volume-card.spec.ts`: the behaviour they describe is gone.

**Order of work**: 1. the unit tests, red; 2. the two cards and the page, green, with their old tests removed; 3. the
end-to-end tests; 4. the notes and the scope; 5. `npm run lint`, `npm run build`, `npm test -- --watch=false` and
`npm run e2e`.

**Deploy and risks**: no migration or configuration, and a tab left open works on. The risks are the width of a
switch with three periods on a phone, which AC-6 covers, and the speed of the fitness chart with several years of days, which is
checked by hand in the browser at the build.
