---
task: 108
status: approved
---

# 108. Total in the middle of "Bike distances"

## Why

The total of all rides (task 106) stands between the title and the switch, but wherever their widths leave it: near the title on an
iPad, right of the middle on a wide screen. The owner wants it in the middle of the card, between a title on the left and the controls on
the right (plan, task 108). It changes the look of the entry on the total in `project-scope.md` (Progress, Distance charts).

## Today

- **The header** is `ChartCard`'s, shared by every chart on the Progress and Measures pages. Only a chart with a `total` gets a grid;
  "Bike distances" is the only one. The others have a header of their own classes, which this task doesn't touch.
- **From 600 px of header width** the grid has one row: the title, the total (at least 144 px, aligned to the right), and the
  switch with the select of a year. The title gets what the others leave. The subtitle is under them, over the whole width.
- **Narrower**, the title and the total share the first row, then comes the subtitle, then the switch with the select.
- **Without a ride** in the days shown the total's place stays, empty, so nothing moves.

Measured in WebKit on the real page (2026-12-27), header widths and heights in px:

| Screen                     | Header's width | Layout today | Height, en / pl |
| -------------------------- | -------------- | ------------ | --------------- |
| iPad landscape (944)       | 614            | one row      | 70 / 70         |
| iPad portrait (656)        | 574            | narrow       | 116 / 116       |
| Phone (390)                | 308            | narrow       | 167 / 169       |
| Computer (1280)            | 950            | one row      | 68 / 68         |
| Computer (1440)            | 1110           | one row      | 68 / 68         |

The switch is 198 px wide in English and 200 in Polish, the select 112, the two side by side 326 and 328. The number is 145 px wide
with five digits ("12,345.6 km"). The title takes 131 px in English and 175 in Polish.

## Behaviour

- In a card wide enough, as on an iPad in landscape and on a computer, the header of "Bike distances" has three columns, each exactly a
  third of it. The title is at the left edge, the total ("All rides" over "1,234.5 km") centred on the middle of the card, and
  the switch and the select at the right edge.
- On an iPad in landscape the select stands under the switch, both ending at the right edge. Where a third of the header holds
  both, as on a computer 1440 px wide, they stand side by side as today.
- The subtitle stands under the title, in the left column.
- The title now fits on one line on an iPad in landscape, where it takes two today.
- In a narrower card, as on an iPad in portrait and on a phone, nothing changes.
- The columns don't depend on what is in them: another period, a longer number, a year without a ride or the other language moves
  neither the title, the total's middle nor the controls.
- Screen readers read the same things in the same order.
- Every other chart's header looks as it does today.

## Acceptance criteria

- **AC-1** Given an iPad in landscape, then the total's middle is the card's middle, the title starts at the header's left edge, and the
  switch and the select end at its right edge, in both languages, each to within 1 px. _(end-to-end)_
- **AC-2** Then on that iPad the total's place is a third of the header, starting a third from its left edge, to within 1 px.
  _(end-to-end)_
- **AC-3** Then on that iPad the title is on one line, the two periods of the switch are in one row, and the select is under them, in both languages.
  _(end-to-end)_
- **AC-4** Then on that iPad the subtitle is under the title and doesn't reach the total's column. _(end-to-end)_
- **AC-5** Given a screen 1440 px wide, then the select stands beside the switch, and AC-1 holds. _(end-to-end)_
- **AC-6** Given a total of 12,345.6 km, then on that iPad the number is on one line, inside its column, and AC-1 holds. _(end-to-end, with the
  number put into the API's answer)_
- **AC-7** When the user goes from 1 year to a year with rides and to one without, then the title, the total's place, the switch and the
  select stay where they are, at every size tested. _(end-to-end)_
- **AC-8** Given an iPad in portrait or a phone, then the title and the total share the first row, the total ends at the right edge, and
  the subtitle and then the switch and the select are under them. _(end-to-end)_
- **AC-9** Then nothing in the header overlaps or leaves the card, and nothing scrolls sideways, in English and the light theme and in Polish and the dark
  one, at every size tested. _(end-to-end)_
- **AC-10** Then the order in the page stays title, subtitle, total, switch, select. _(web unit test)_
- **AC-11** Given a chart without a total, then its header has none of the grid's classes. _(web unit test; and the Progress and Measures pages
  looked at by hand before and after)_

## Out of scope

- The layout in portrait and on a phone, and the header of every other chart.
- The total itself: what it counts, its text, when there is none (task 106).
- The API, its contract and the texts.

## Decisions

From the plan (2026-12-27):

- Three columns of equal width: the title on the left, the total centred, the switch and the select on the right.

Found while measuring (2026-12-27), with no choice left:

- **No gaps between the columns.** With today's 12 px gaps a third of the header on an iPad in landscape is 196.8 px, and the switch
  would break onto two lines in both languages, by 1 and 3 px. Without gaps a third is 204.8. The parts still stand apart, as
  the title and the number are narrower than their columns: at least 35 px, in Polish with five digits.
- **The 600 px at which the row starts stay.** A third of 600 is 200, just enough for the Polish switch (199.8).

From the owner's answers (2026-12-27), all as recommended:

- Q1: where a third can't hold the select beside the switch, it stands under it, both aligned to the right; side by side once a third
  holds both (a header of about 984 px). Rejected: always side by side, as on an iPad in landscape the equal outer columns would then
  leave nothing for the total; and a smaller switch or select, which breaks the 44 px or needs shorter names.
- Q2: the subtitle stands under the title, in the left column, which corrects the plan task. The header is 82 px high on an iPad in landscape,
  70 today, in both languages. Rejected: the whole width under the three (99 px), about 55 px away from its title once the select is
  under the switch; and the two left columns (77 px in English, 86 in Polish), where Polish leaves one word on a second line. Task 106 turned the left column down
  because it was 120 px wide then; it is 205 now.
- Q3: a card too narrow for three columns stays as it is. Rejected: the total centred on a row of its own, about 50 px higher on a
  phone.

## Open questions

None.

## Scope changes

To `project-scope.md`, when built:

- **Progress → Distance charts**, the entry on the total (task 106): "in the card's header between the title and the switch" becomes "in the
  middle of the card's header, in three columns of equal width: the title with the subtitle under it, the total, and the switch with the select of a year, under it
  where a third can't hold both (task 108). In a narrow card, as in portrait and on a phone, the total is at the right edge beside the
  title, and the switch goes under them".

## Plan

A small task: the web app only, with no change to the API, its contract or the database.

**Approach.** Only the classes of the header's grid change, in the `total()` branches of `chart-card.html`; the elements and their order stay. Tried on the
real page with injected styles: the numbers above come from it.

- *Three equal columns*: `grid-cols-3`, which is `repeat(3, minmax(0, 1fr))`. The `0` matters: a plain `1fr` never gets narrower than its content, so a
  long number would widen its column and move the others.
- *The subtitle beside the select*: two rows, `auto` and `1fr`. The title and the subtitle take one each; the total and the controls span both, so
  their height doesn't push the subtitle away from the title.
- *The select goes under the switch by itself*: the controls are already a wrapping flex row; `justify-end` aligns each of its lines to the
  right. So no second width is written down for when they stand side by side. Rejected: a container query at 984 px, which would have to follow every
  change of a name.

**Changes** (under `web/projects/workouterr/src/app/features/`)

- `charts/chart-card/chart-card.html`: from 600 px of header width, the columns, the rows, no column gap, the total centred, the controls aligned to the
  right; the comment above the header.
- `charts/CLAUDE.md`: the entry on `total` (equal columns, why without gaps, the subtitle's place).

**Tests**, written or changed first and seen failing, except the guards:

| Criterion           | Test                                                                                              | Where                  |
| ------------------- | ------------------------------------------------------------------------------------------------- | ---------------------- |
| AC-1 to AC-4        | "has the total of all rides in the days shown": the places in landscape, which today expect the select beside the switch | `e2e/progress.spec.ts` |
| AC-5                | the same test, with a third size, 1440 × 900                                                      | `e2e/progress.spec.ts` |
| AC-6                | the same test, with `totalKilometers` replaced in the answer (`page.route`)                       | `e2e/progress.spec.ts` |
| AC-7                | the same test, which compares the switch and the select today: the title and the total's place too | `e2e/progress.spec.ts` |
| AC-8, AC-9 (guards) | the same test, on a phone and in portrait, with `expectHeaderInsideCard` and `expectNoSidewaysScroll` | `e2e/progress.spec.ts` |
| AC-10 (guard)       | "has a total between the title and the switch", with the subtitle and the select                  | `chart-card.spec.ts`   |
| AC-11 (guard)       | new: a card without a total has no grid                                                           | `chart-card.spec.ts`   |

**Order**: the unit guards; the end-to-end test, seen failing in landscape; the classes; the scope and the notes; then `npm run lint`,
`npm run build`, `npm test -- --watch=false` and `npm run e2e`.

**Deploy and risks**

- The Polish switch has 5 px to spare on an iPad in landscape. If a browser draws the text wider, the switch breaks onto two lines: higher, but nothing
  overlaps. CI measures it on Linux too (AC-3).
- No session screen is touched, so `/ipad-check` isn't due.
