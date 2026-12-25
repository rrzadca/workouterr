---
task: 95
status: done
---

# 95. "All" on "Changes over time"

## Why

The owner wants to see the weight and the measures over their whole history (2026-12-25). Today nothing older than a year can be
seen on this chart: task 76 took "All" off every chart, and the select of years (task 92) is on the Progress charts alone.

## Today

- "Changes over time" offers 3 months and 1 year, and opens on 3 months. The FTP chart under it offers 1 year and All.
- `GET /api/body/chart` still answers `ALL`, kept for old tabs and covered by API tests. The word is translated already: "All",
  "Wszystko".
- Beside the title the header has the button "Last added measures" and the switch. On a phone the button has a line of its own.

## Behaviour

- The switch offers 3 months, 1 year and All, in this order. The chart still opens on 3 months.
- All shows every weekly average of the weight and every measure, from the first ever to the current week.
- As in every period, each line's change in % starts at its first value shown, so on All at the first one ever. The weight's trend
  goes through all the weekly averages.
- An entry added or deleted while All is picked shows on All. The FTP chart keeps its own period.
- The header stays whole on a phone, in both languages.

**For clients**: nothing changes in the API. Older tabs work as before.

## Acceptance criteria

- **AC-1** Given the Measures page, when it opens, then "Changes over time" offers "3 months", "1 year" and "All" ("3 miesiące",
  "1 rok", "Wszystko"), with "3 months" chosen and asked for. _(web unit test)_
- **AC-2** Given the page, when All is picked on "Changes over time", then it alone asks for `ALL`, and the old lines stay until
  the answer. _(web unit test)_
- **AC-3** Given All is picked, when an entry is added, then the chart asks for `ALL` again. _(web unit test)_
- **AC-4** Given the Progress charts, then their periods are still 3 months and 1 year, and the FTP chart's 1 year and All.
  _(the existing web unit tests, unchanged)_
- **AC-5** Given a weight of 400 days ago and one of today, then 3 months and 1 year show one point and All both, the last with its
  change since the first. In English and the light theme, and in Polish and the dark one, on an iPad-sized and a phone-sized
  viewport. _(end-to-end)_
- **AC-6** Given the header with its button and three periods, then its parts are whole, inside the card and not over one another,
  on both viewports in both languages. _(end-to-end)_

## Out of scope

- "All" on the Progress charts, where a year can be picked instead.
- A select of years on the Measures charts.
- Merging points on a long history: a weekly point is about 52 a year, so several years can look crowded.

## Decisions

From the owner's request (2026-12-25):

- "Changes over time" gets All beside its two periods. This takes back task 76 for this chart.

Found while reading the code (2026-12-25), with no choice left:

- The chart still opens on 3 months: the request adds a period and doesn't change the first one, confirmed for this chart at
  task 94.
- The API needs no change.

## Open questions

None.

## Scope changes

To apply to `project-scope.md` when built:

- **Body measures → Changes over time**: 3 months (at first), 1 year and All (back since task 95).
- **Body measures → FTP chart**: All is no longer on this chart alone.
- **Progress → Volume chart**, the "All" entry: "Changes over time" joins the exceptions.

## Plan

A small task: the web app only, with no change to the API, its contract or the database.

**Approach.** `ChartCard` already takes its periods as an input, which the FTP card uses. `ChangesCard` gives its own three in
the same way. Rejected: adding `ALL` to `usualPeriods`, which would put it on the Progress charts too.

**Changes** (under `web/projects/workouterr/src/app/features/`)

- `measures/changes-card/changes-card.ts` and `.html`: `periods`, passed to `ChartCard`.
- `charts/chart-periods.ts`: its comment, which says that the FTP chart alone has `ALL`.
- `charts/chart-card/chart-card.html`: only if AC-6 shows that the switch doesn't fit.
- Notes: `charts/CLAUDE.md`, `measures/CLAUDE.md`.

**Tests**, changed first and seen failing, except the guards:

| Criterion | Test | Where |
| --------- | ---- | ----- |
| AC-1, AC-2 | The periods, the first request, and a request for All | `measures.spec.ts`, `changes-card.spec.ts` |
| AC-3 | "asks for the periods picked, not the first ones, after an entry is added" | `measures.spec.ts` |
| AC-4 | The existing tests (guards) | `ftp-card.spec.ts`, `progress.spec.ts` |
| AC-5, AC-6 | A new test of an old and a new weight | `e2e/measures.spec.ts` |

**Order of work**: 1. the unit tests, red, then the periods, green; 2. the end-to-end test; 3. the notes and the scope; 4. lint,
build, unit and end-to-end tests.

**Deploy and risks**: no migration or configuration. The one risk is the width of the header on a phone, which AC-6 covers.
