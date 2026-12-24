---
task: 82
status: approved
---

# 82. First periods on the Measures page

## Why

Task 78 made every chart open on 1 year. On the Measures page that suits neither chart: weight and measures are entered
every few days, so the last 3 months are what the owner looks at, while an FTP test is done a few times a year, so its
line needs every result. "Changes over time" should open on 3 months and the FTP chart on All (2026-12-23).

## Today

- **"Changes over time"** opens on 1 year and offers 3 months and 1 year.
- **"FTP"** opens on 1 year and offers 1 year and All.
- **The Progress page's charts** ("Volume" and the two distance charts) open on 1 year and offer 3 months and 1 year.
- **In the code**, all five start from one shared value, `firstPeriod` (`features/charts/chart-periods.ts`). A picked
  period is forgotten when the page is left.
- **The API** already answers each of these periods; the web app names the period in every request.

## Behaviour

**"Changes over time"**

- It opens on 3 months, with "3 months" picked in the switch. 1 year is one tap away.
- So the changes in % are at first since each line's first value of the last 3 months, not of the year.
- With entries, but none in the last 3 months, the card says "Nothing in this period." at first; 1 year shows those of
  the last year.

**"FTP"**

- It opens on All, with "All" picked in the switch: every date with a result is on the line. 1 year is one tap away.
- So "Nothing in this period." no longer shows at first; it can only after picking 1 year.

**Everything else**

- The switches keep their options and order, each chart's period is still its own, and a pick is still forgotten when
  the page is left.
- The Progress page's charts still open on 1 year.

## Acceptance criteria

- **AC-1** Given the Measures page, when it opens, then its only request for the changes is for 3 months, and that switch
  has "3 months" picked. _(web unit test)_
- **AC-2** Given an FTP result, when the page opens, then its only request for the FTP chart is for All, and that switch has
  "All" picked. _(web unit test)_
- **AC-3** Given the open page, when 1 year is picked on one of the two charts, then only that chart asks again, for 1 year,
  and the other keeps its period. The options are still 3 months and 1 year, and 1 year and All. _(web unit test)_
- **AC-4** Given an entry added or deleted, then each chart asks again for the period picked in it, not for the one it opened
  on. _(web unit test)_
- **AC-5** Given FTP results, but none in the last year, then they are on the chart at first, and picking 1 year says "Nothing
  in this period." _(web unit test)_
- **AC-6** Given the Progress page, when it opens, then its three charts each ask for 1 year. _(web unit test, the existing
  ones unchanged)_
- **AC-7** Given a user with an FTP result from 400 days ago and one from today, then the chart has both at first and only
  today's with 1 year picked, in both languages, on an iPad-sized and a phone-sized viewport. _(end-to-end)_
- **AC-8** Given the box open on "Changes over time", when 1 year is picked, then the box closes. _(end-to-end, the existing
  check from the other side)_

## Out of scope

- The periods each chart offers, and the Progress page.
- Remembering the picked period.
- The API and the demo's data. The demo needs no change: its weights go back 82 days and its measures 79, so both are
  whole within 3 months, and its four FTP results are all within the year.

## Decisions

- 2026-12-23 (the plan task): "Changes over time" opens on 3 months, the FTP chart on All, the Progress charts stay on 1
  year. This replaces task 78's "every chart opens on 1 year" for the Measures page alone.
- 2026-12-24 (from today's rules, no choice needed): with nothing in the last 3 months the changes card says so, as for any
  empty period (Scope: Body measures, Changes over time). It doesn't move to 1 year by itself.

## Open questions

None.

## Scope changes

Applied when built, in `project-scope.md`:

- **Progress → Volume chart → Periods**: "1 year (at first, like every chart since task 78; 3 months before)" becomes "1
  year (at first, since task 78) and 3 months".
- **Body measures → Changes over time → Periods**: "3 months (at first, since task 82) and 1 year".
- **Body measures → FTP chart → Periods**: "All (at first, since task 82) and 1 year; All is on this chart alone".
- **Body measures → FTP chart**: "With none in the last year the card says so" gains "once 1 year is picked".

## Plan

A small task: web only, with no change to the API or the database.

**Approach.** Each Measures chart names its own first period where it creates its `period` signal, beside its other
choices. The shared value stays for the three Progress charts, renamed `usualFirstPeriod` to match `usualPeriods` beside it:
the usual one, unless a chart says otherwise. Rejected: an input on `ChartCard`, which only shows the period and doesn't
own it; the page needs it for its request before the card exists.

**Changes**

- `features/charts/chart-periods.ts`: the rename and its comment; `volume-card.ts` and `distance-card.ts` follow.
- `features/measures/measures.ts`: `period` starts at `THREE_MONTHS`.
- `features/measures/ftp-card/ftp-card.ts`: `period` starts at `ALL`.
- Notes: `features/charts/CLAUDE.md` (what `chart-periods.ts` has), `features/measures/CLAUDE.md` (the two first periods),
  `web/CLAUDE.md` (the renamed value, in the Progress entry).
- `project-scope.md`: the scope changes above.

**Tests**, changed first and seen failing, except those marked as guards:

| Criterion | Test | Where |
| --------- | ---- | ----- |
| AC-1 | The first request is for `THREE_MONTHS`, "3 months" is checked | `measures.spec.ts` |
| AC-2 | The first request is for `ALL`, "All" is checked | `measures.spec.ts`, `ftp-card.spec.ts` |
| AC-3 | "asks for another period…" and "switches the period of the FTP chart alone", now picking 1 year | `measures.spec.ts`; options in `changes-card.spec.ts` and `ftp-card.spec.ts` (guards) |
| AC-4 | New: 1 year picked on both charts, an entry added, both ask for 1 year | `measures.spec.ts` (guard) |
| AC-5 | "says so without a result in the last year…", turned round | `ftp-card.spec.ts` |
| AC-6 | The existing expectations of `ONE_YEAR` | `progress.spec.ts`, `volume-card.spec.ts`, `distance-card.spec.ts` (guards) |
| AC-7 | "an FTP result is added, charted and deleted": two points at first, one after 1 year | `e2e/measures.spec.ts` |
| AC-8 | The last lines of the first test pick "1 year" | `e2e/measures.spec.ts` |

AC-8's test has to change: it picks "3 months" today, which would already be picked, so nothing would change and the box
would stay open. `e2e/demo.spec.ts` keeps its expectations; it runs as a guard.

**Order of work**: 1. the unit tests, red, then the two first periods, green; 2. the rename; 3. the end-to-end tests; 4. the
notes and the scope; 5. every web check (`lint`, `build`, `test`, `e2e`).

**Deploy and risks**: no migration or configuration. A tab left open keeps 1 year until it is reloaded, and the API answers
both. The session screen doesn't change, so `/ipad-check` isn't due.
