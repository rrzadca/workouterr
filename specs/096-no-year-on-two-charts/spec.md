---
task: 96
status: done
---

# 96. "All" in place of the year on "Fitness, fatigue and form"

The folder keeps its first name: "Volume" was to change too, until the owner's decision at the build (Decisions).

## Why

This chart is for the last weeks and months, and the select with the calendar years (task 92) gives it a choice the owner
doesn't want there (plan, task 96). In its place it gets the period "All", so older training can still be seen on it (the
owner, 2026-12-26). "Volume" and the two charts of distances keep the select. This takes back part of task 92, and of task 76,
which removed "All" (`project-scope.md`, Progress).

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

- "Fitness, fatigue and form" has the switch alone: 3 months, 1 year and All, in this order. It still opens on 3 months. No
  select, however far back the history goes.
- **All** has a point for every day from the first load ever to today. A day has the same numbers in every period.
- The card isn't shown to a user without any load ever, as today. For one who last trained long ago it is, near 0.
- "Volume", "Bike distances" and "Walking and running distances" work as today, with 3 months, 1 year, their select and
  "Nothing in 2024.".
- The header stays whole on a phone, in both languages.

**For clients**: nothing changes. The API still takes a `year` for the chart, so a tab left open works on.

## Acceptance criteria

- **AC-1** Given years from 2024 to 2026, when the Progress page opens, then the volume and the two distance cards have the
  select, with "Year", 2026, 2025 and 2024, and the fitness card has none. _(web unit test)_
- **AC-2** Given the same page, then the fitness card offers "3 months", "1 year" and "All" ("3 miesiące", "1 rok", "Wszystko"),
  with "3 months" chosen and asked for, and the other cards only the first two. _(web unit test)_
- **AC-3** Dropped with the change of "Volume".
- **AC-4** Given an answer without a day, then the fitness card isn't there and leaves no gap. _(web unit test)_
- **AC-5** Given the volume or a distance card, when a year is picked, then it alone shows that year, says when it is empty,
  and goes back to its period, as today. _(web unit test)_
- **AC-6** Given training two years ago and this year, then the fitness card has no select, 1 year doesn't show the older
  training and All does, its header is whole, and the other cards still show each year. In English and the light theme, and
  in Polish and the dark one, on an iPad-sized and a phone-sized viewport. _(end-to-end)_
- **AC-7** Given a demo, then its walking and running chart still offers its years. _(end-to-end)_
- **AC-8** Given the fitness card, when All is picked, then that card alone asks for `ALL`, and the old lines stay until the
  answer. _(web unit test)_

## Out of scope

- Removing `year` from the endpoint. It costs nothing to keep, and older tabs send it. The API's tests for it stay.
- The list of years. It still starts at the oldest activity of any kind, gym sessions too, so someone who lifted for years
  before their first ride can pick years that are empty on both distance charts. The card then says so.
- The select, periods and first period of every other chart.
- Merging points on a long history. Several years of days look crowded: with six years of dense rides, tried at the build, the
  fatigue is a band that hides the fitness.

## Decisions

From the plan (2026-12-26):

- The distance charts keep the select, and only the web app changes.

From the owner's answers (2026-12-26):

- Q1: "All" comes back, so training older than a year can be seen. Rejected: no "All" either, as the plan recommended.
- At the build: "Volume" keeps its select, without "All", so only the fitness chart changes. The fitness chart keeps "All"
  though it is crowded over many years.

Found while reading the code (2026-12-26), with no choice left:

- The API needs no change: it answers `ALL`.
- The screen readers' table keeps every Sunday, so All has about 52 rows a year for each of its three lines.
- No text goes away: "Year" and "Nothing in 2024." are still used by the other charts.

## Open questions

None.

## Scope changes

Applied to `project-scope.md`:

- **Progress → Picking a year**: the fitness chart has "All" in place of the select (since task 96).
- **Progress → Fitness, fatigue and form**: 3 months (at first), 1 year and All, without the picked year and its January 1; the
  crowding is accepted; the screen readers' table ends today.
- **Progress → Volume chart**: in the "All" entry the fitness chart joins the exceptions.

## Plan

A small task: the web app only, with no change to the API, its contract or the database.

**Approach.** The fitness card stops using `ChartChoice` and holds a plain `period` signal, and keeps its last answer with a
`linkedSignal`, exactly as `FtpCard` does. Like it, it gives `ChartCard` its own `periods`, with `ALL`. `ChartChoice` and
`lastAnswerOf` stay for the cards with years. Rejected: adding `ALL` to `usualPeriods`, which would put it on the other charts
too; and only no longer passing `years`, which leaves code for a picked year that nothing can reach.

**Changes** (under `web/projects/workouterr/src/app/features/`)

- `progress/fitness-card/` (`.ts`, `.html`): `period` in place of `choice`, and `periods`; the `years` input, `shownYear`,
  `emptyPeriod` and the bindings of `year` and `yearPicked` go. `isShown` is only "no answer yet, or some day".
- `progress/progress.html`: the fitness card no longer gets `years`. Comments in `progress.ts`, `chart-choice.ts` and
  `charts/chart-periods.ts` follow.
- Notes: `web/CLAUDE.md` (Progress), `charts/CLAUDE.md`, `docs/design/README.md` (the charts with the select).

**Tests**, changed first and seen failing, except the guards:

| Criterion | Test | Where |
| --------- | ---- | ----- |
| AC-1 | "offers the same years on the volume and the two charts of distances…"; the count of selects after a new day, 4 → 3 | `progress.spec.ts` |
| AC-2 | "opens the fitness, with All, and the volume on 3 months…" | `progress.spec.ts`, `fitness-card.spec.ts` |
| AC-4 | "isn't there without any load…" (guard) | `fitness-card.spec.ts` |
| AC-5 | "changes the year of one card only", "asks for a picked year…" (guards) | `progress.spec.ts`, `volume-card.spec.ts`, `distance-card.spec.ts` |
| AC-6 | "shows a picked year on each chart but the fitness", "shows the older training on All of the fitness" | `e2e/progress.spec.ts` |
| AC-7 | "the demo charts its lifts, its rides…" (guard) | `e2e/demo.spec.ts` |
| AC-8 | "asks for All when it is picked…" | `fitness-card.spec.ts` |

The tests of a picked year go from `fitness-card.spec.ts`: the behaviour they describe is gone.

**Deploy and risks**: no migration or configuration, and a tab left open works on. The width of a switch with three periods on a
phone is covered by AC-6. The speed with six years of days, checked by hand at the build in WebKit on a Mac: about 0.2 s from the
tap to the new points.
