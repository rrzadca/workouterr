---
task: 94
status: approved
---

# 94. New first periods on the charts, and the latest year first

## Why

The owner looks at the last months most often, so "Fitness, fatigue and form" and "Volume" should open on 3 months. The FTP
chart, with a few tests a year, should open on 1 year. In the select of years the current year is the one picked most, and
today it is the last in the list (plan, task 94). This replaces three earlier decisions: 1 year at first on the Progress charts
(task 78), All at first on the FTP chart (task 82), and the oldest year first (task 92, Q3).

## Today

| Chart                                 | Periods             | Opens on | Select of years |
| ------------------------------------- | ------------------- | -------- | --------------- |
| Fitness, fatigue and form             | 3 months, 1 year    | 1 year   | yes             |
| Volume                                | 3 months, 1 year    | 1 year   | yes             |
| Bike distances                        | 3 months, 1 year    | 1 year   | yes             |
| Walking and running distances         | 3 months, 1 year    | 1 year   | yes             |
| Bike distance by year                 | none, whole history | –        | no              |
| Changes over time (Measures)          | 3 months, 1 year    | 3 months | no              |
| FTP (Measures)                        | 1 year, All         | All      | no              |

- **The select** has "Year" first, then the years, oldest first: "Year, 2024, 2025, 2026". The API sends them in that order.
- **The FTP chart without a point** says "Nothing in this period.", or, when the period's results all lack a weight from
  their day, "No result in this period has a weight from the same day. Add that day's weight to see it here."
- **A demo** has FTP results from 340, 230, 110 and 19 days ago, so all four, with their trend, are on the chart in both of its
  periods.

## Behaviour

**First periods**

- "Fitness, fatigue and form" and "Volume" open on 3 months. 1 year is one tap away.
- The changes in % on "Volume" are therefore at first since each line's first point of the last 3 months. The fitness
  numbers of a day don't change, as they are the same in every period.
- Picking "Year" again after a year goes back to the period shown before it, so to 3 months when none was picked.
- "Changes over time" stays on 3 months, the two distance charts on 1 year (Q2).

**The FTP chart**

- It opens on 1 year and still offers 1 year and All.
- With results, but none in the last year, it opens on "Nothing in this period.", with the switch above it. The FTP tile higher
  on the page still shows the latest result and its date.
- The trend is of the last year's results at first, and still needs three of them.

**The select of years**

- "Year" stays first (Q3). Then comes the current year and each one before it, down to the oldest: "Year, 2026, 2025, 2024".
- "Bike distance by year" keeps its bars from the oldest year to the current one, as time runs on every chart.

**For clients**: nothing changes in the API. Older tabs work as before.

### Worked example

Seen on Friday, December 25, 2026, 1 year starts on Monday, December 22, 2025.

| FTP results, each with a weight             | 1 year (at first)       | All         |
| ------------------------------------------- | ----------------------- | ----------- |
| Dec 21, 2025                                | Nothing in this period. | one marker  |
| Dec 22, 2025                                | one marker              | one marker  |
| Nov 10, 2025, Mar 7, Sep 12 and Dec 6, 2026 | three, trend            | four, trend |

## Acceptance criteria

**First periods**

- **AC-1** Given the Progress page, when it opens, then the fitness and volume cards each ask for 3 months, with "3 months"
  chosen, and the two distance cards for 1 year, with "1 year" chosen. _(web unit test)_
- **AC-2** Given the fitness or volume card as it opened, when a year and then "Year" is picked, then it shows 3 months again;
  a distance card shows 1 year. _(web unit test)_
- **AC-3** Given the Measures page, when it opens, then the FTP chart asks for 1 year, with "1 year" chosen, and "Changes over
  time" for 3 months, with "3 months" chosen. _(web unit test)_

**The FTP chart**

- **AC-4** Given the FTP chart, then its periods are "1 year" and "All" ("1 rok", "Wszystko"), and picking All asks for it.
  _(web unit test)_
- **AC-5** Given results, but none in the last year, when the page opens, then the card says "Nothing in this period.", keeps
  its switch and legend, and has no trend; when All is picked, then the results show. _(web unit test)_
- **AC-6** Given only results without a weight in the last year, when the page opens, then the card says that a weight is
  missing. _(web unit test)_

**The select of years**

- **AC-7** Given years from 2024 to 2026, then each of the four selects has "Year", 2026, 2025 and 2024, in this order. _(web
  unit test)_
- **AC-8** Given rides in several years, then the bars of "Bike distance by year" run from the oldest to the current one.
  _(the existing web unit and end-to-end tests, unchanged)_

**Whole flow**, in English and the light theme, and in Polish and the dark one, on an iPad-sized and a phone-sized viewport

- **AC-9** Given an FTP result of 400 days ago and one of today, then the chart opens with today's alone, and All shows both.
  _(end-to-end)_
- **AC-10** Given a history over three years, then the fitness and volume cards open on 3 months, the distance cards on 1
  year, and the select lists the current year first. _(end-to-end)_
- **AC-11** Given a new demo, then its FTP chart opens with its four results and their trend, as today. _(end-to-end)_

## Out of scope

- Remembering the picked period between visits.
- A select of years on the Measures charts.
- Changing the periods the API answers, or the order of its years.

## Decisions

From the plan (2026-12-25):

- Fitness and volume open on 3 months; "Changes over time" stays on 3 months; the current year comes first in the select.

From the owner's answers (2026-12-25):

- Q1: the FTP chart keeps 1 year and All, and opens on 1 year, against the plan's 3 months. Rejected: adding 3 months, and
  opening on it.
- Two questions fell away with it. An empty FTP chart at first is now rare, and says so as any empty period does. The demo needs
  no newer results, as its four are all of the last year.

- Q2: the two distance charts stay on 1 year, whose months show the season. Rejected: 3 months, which has about 14 weeks.
- Q3: "Year" stays first in the select, as its name and the way back to a period. Rejected: last, where it would move down as
  years are added.

Found while reading the code (2026-12-25), with no choice left:

- The years are turned round in the browser, as the plan recommends, in the one place that builds the select for all four
  cards. Turned round in the API, they would change the answer older tabs get, for no gain.
- The messages for an empty period fit as they are, so there is no new text to translate.

## Open questions

None.

## Scope changes

To apply to `project-scope.md` when built:

- **Progress → Picking a year**: the current year first, then each one before it, down to the oldest.
- **Progress → Fitness, fatigue and form**, and **Volume chart**: 3 months at first (since task 94), and 1 year.
- **Progress → Distance charts**: unchanged, 1 year at first.
- **Body measures → FTP chart**: 1 year (at first, since task 94) and All; with none in the last year the card says so at once.

## Plan

A small task: the web app only, with no change to the API, its contract or the database.

**Approach.** Three charts now open on 3 months (fitness, volume, changes) and three on 1 year (both distances, FTP), so no
first period is the usual one. The shared `usualFirstPeriod` goes, and each chart names its own, as the two on Measures do since
task 82. `ChartChoice` takes the first period when it is created, without a default, so the compiler finds a card that forgot
it. Rejected: keeping a shared default with three exceptions, which hides what a chart opens on.

**Changes** (under `web/projects/workouterr/src/app/features/`)

- `charts/chart-periods.ts`: `usualFirstPeriod` goes; `usualPeriods` stays.
- `progress/chart-choice.ts`: a constructor with the first period.
- `progress/fitness-card/fitness-card.ts`, `progress/volume-card/volume-card.ts`: `new ChartChoice('THREE_MONTHS')`.
- `progress/distance-card/distance-card.ts`: `new ChartChoice('ONE_YEAR')`.
- `measures/ftp-card/ftp-card.ts`: `period` starts at `ONE_YEAR`.
- `charts/chart-card/chart-card.ts`: `yearOptions` lists the years from the last to the first, after "Year". The `years` input
  stays oldest first, as the API gives it.
- Notes: `web/CLAUDE.md` (Progress), `charts/CLAUDE.md`, `measures/CLAUDE.md`.

**Tests**, changed first and seen failing, except the guards:

| Criterion | Test | Where |
| --------- | ---- | ----- |
| AC-1 | First requests and chosen periods | `progress.spec.ts`, `volume-card.spec.ts`, `fitness-card.spec.ts`; `distance-card.spec.ts` (guard) |
| AC-2 | A given first period, and the way back to it | `chart-choice.spec.ts` |
| AC-3 | First requests and chosen periods | `measures.spec.ts` (guard for "Changes over time") |
| AC-4 | The names of the periods (guard), and a request for All | `ftp-card.spec.ts` |
| AC-5 | "shows every result at first…", turned round | `ftp-card.spec.ts` |
| AC-6 | "says so when no result of the period has a W/kg…", on 1 year | `ftp-card.spec.ts` |
| AC-7 | The order of the options | `chart-card.spec.ts`, `progress.spec.ts` |
| AC-8 | The existing tests, unchanged | `yearly-distance-card.spec.ts`, `e2e/progress.spec.ts` (guards) |
| AC-9 | "an FTP result is added, charted and deleted" | `e2e/measures.spec.ts` |
| AC-10 | "shows a picked year on each chart" | `e2e/progress.spec.ts` |
| AC-11 | "the demo charts its lifts, its rides…" | `e2e/demo.spec.ts` (guard) |

Two existing tests need care:

- The first test of `e2e/progress.spec.ts` picks "3 months" to close the box on "Volume". It would already be chosen, so nothing
  would close: it picks "1 year" instead.
- `e2e/demo.spec.ts` reads the current and the previous year from the end of the list; they are now right after "Year".

**Order of work**: 1. the unit tests, red, then the first periods, green; 2. the order of the years, the same way; 3. the
end-to-end tests; 4. the notes and the scope; 5. `npm run lint`, `npm run build`, `npm test -- --watch=false` and `npm run e2e`.

**Deploy and risks**: no migration or configuration, and a tab left open works on. No layout changes.
