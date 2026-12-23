---
spec: spec.md
status: done
---

# Plan: 72. Chart of the weight and the measures

## Approach

- **Three layers, each with one job.** The domain works out the points from exact decimals, the API picks the entries of
  the period and answers five lines, and the browser draws them. The browser never computes a percentage.
- **An endpoint of its own**, `GET /api/body/chart`, not more fields on `GET /api/body`. The period changes often and
  the cards don't depend on it; and a failed chart must leave the two cards working (AC-20), which needs two requests.
- **One domain rule for both kinds of line**: `BodyChartRules.Points(line, values)`, shaped like `ChartRules.Points`.
  `WEIGHT` first turns its values into weekly averages, `MEASURE` into one value per date; the change since the first
  value is then the same code.
- **The week's arithmetic moves to the domain.** The chart and the Weight card must round the same average the same way
  (AC-13). Today that code is in the API's `BodyWeightWeek`. The domain can't call the API, so the week's edges and the
  average move to `Workouterr.Domain/Body/BodyWeek`, and `BodyWeightWeek` calls them. Rejected: a second copy.
- **The page asks, the card shows, the chart draws.** `Measures` owns both requests and the chosen period, so one place
  reloads both after a change. `ChangesCard` holds the switch, the rows, the messages and the hidden table.
  `ChangesChart` is the only file that imports ECharts. The rows and the table don't need it, so they show even while
  it loads.
- **`@defer` around `ChangesChart`.** The page is already lazy, but the router preloads every page right after the first
  load, and would preload ECharts with it. A deferred block is a separate file, fetched only when Measures is opened.
- **No tooltip and no legend from ECharts.** The spec's rows do both jobs. That leaves the line chart, the grid, the mark
  line (the vertical line at the tapped date) and the SVG renderer.
- **Our own click listener**, not ECharts' events: those fire on a drawn point, while the spec wants a tap anywhere to
  pick the nearest date. `convertFromPixel` turns the tap into a time, and a pure function finds the nearest date.

### Checked before writing this

A throwaway page with ECharts 6.1.0, five lines and twelve weeks, outside the repository:

| Question                      | Answer                                                                         |
| ----------------------------- | ------------------------------------------------------------------------------ |
| Size of the parts used        | 173 kB gzipped, 492 kB minified (6 kB of the gzipped size is the mark line)    |
| Our production CSP, in WebKit | draws, nothing in the console; no `new Function` in the bundle                 |
| A tap between two points      | our listener gets it, and the line lands on the nearest date                   |
| Scrolling the page by touch   | ECharts sets no `touch-action`; the real check is on the iPad                  |
| jsdom (the unit tests)        | draws once given a size; colours and points can be read from the SVG           |
| Axis ends of −9% to +4%       | labelled +3% and +4% side by side, so we work out the ends and the step        |
| A single date                 | labels the same day twice, so the axis gets 3 days on each side and whole days |
| Several years                 | "1 Jan" repeats without its year, so a long span is labelled by month and year |

## Changes

**Domain** (through the `domain-rule` skill)

- `contracts/domain-cases/body-chart.json`: input `line` (`WEIGHT` or `MEASURE`) and `values` (`date`, `value` or null),
  in the order they were added; expected `date`, `value`, `changePercent`.
- `Body/BodyWeek.cs`: `Of(date)` (Monday and Sunday), `SaturdayOf`, `PreviousMonday`, `Average`. Dates still stop at the
  first and last .NET can hold.
- `Body/BodyChartRules.cs`: the rule. Change: `Round((value − first) / first × 100, 1, AwayFromZero)`. The limits keep
  the first value above zero.

**API** (through the `api-change` skill)

- `GET /api/body/chart?today=2026-12-23&period=THREE_MONTHS` (`GetBodyChart`): login needed, demos included.
  - `period`: `THREE_MONTHS`, `ONE_YEAR` or `ALL`. Bound as a string and read with `WireNames.TryParse`, with a document
    transformer that shows the enum, like the exercises' muscle groups. Unknown, or a missing parameter: 400.
  - Answers `weight`, `chest`, `arm`, `waist` and `leg`, each a list of `date`, `value` and `changePercent`.
- **Start**: the Monday of the week that holds `today.AddMonths(-3)` or `AddYears(-1)`. .NET already uses the month's last
  day when the day doesn't exist (AC-9). Near year 1 it stops at the first date instead of failing.
- **End**: the current week's Sunday, for both kinds (AC-10).
- Two queries, one per table, ordered by `AddedAt`, then `Id`, as the last values are. No schema change and no new index:
  both tables have one on the user and the date.
- `BodyWeightWeek` uses `BodyWeek`; `GET /api/body` answers exactly as before.
- **Demo**: the spec's 24 weights and 10 sets of measures join `demo-template.json`, oldest first. No code changes.

**Web** (`features/measures/`)

- `measures.ts`: a `period` signal and a second `httpResource`. Its last answer is kept in a `linkedSignal`, as a
  resource forgets its value when its request changes and the old lines must stay (AC-17). `reloadIf` reloads both.
- `changes-card/`: the title, the switch (the radio group stand-in, as on Progress), the rows, the four messages and a
  table that only screen readers get. "No entries at all" comes from the overview the page already has.
- `changes-chart/`: one ECharts instance.
  - `afterRenderEffect` reads the tokens and calls `setOption`. It runs after `ThemeService` has changed `data-theme`; a
    plain `effect` could read the old theme's colours.
  - A `ResizeObserver` resizes it; `DestroyRef` disposes of both.
  - `animation` is off when `prefers-reduced-motion` is set.
  - Dates are midnight UTC (`useUTC`), as in `week.ts`. Labels come from `Intl`, so ECharts' language files aren't
    needed.
- `changes-format.ts`, pure: the rows for a date, the nearest date, the table, and the vertical axis's ends and step.
- `chart-lines.ts`: each line's name, token and marker, once, for the drawing and the rows. The markers are SVG paths,
  which ECharts takes as they are, so both show the same shape.
- **Signs**: `Intl` with `signDisplay: 'exceptZero'`: "+0.4%", "0.0%", "-1.7%", and "−0" never appears.
- `tokens.css`: the five colours in both themes, and their Tailwind names.
- `en.json`, `pl.json`: the card's texts. `package.json`: `echarts` 6.1.

**End-to-end**: `measures.spec.ts` gets the chart in both of its languages, a phone viewport and the jump check.

**Docs**: the spec's scope changes; the Body and domain entries in `api/CLAUDE.md`; the Measures entry in
`web/CLAUDE.md`; the demo's notes; `docs/design/README.md`. No change on the server.

## Tests

Each is written first and seen failing.

| Criterion     | Test                                                                                                    | Where                                            |
| ------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| AC-1 to 6     | one case or more each; the spec's worked example is one                                                 | `body-chart.json`, `BodyChartTests`              |
| AC-7          | entries added newest first come out oldest first, all five lines                                        | `BodyChartEndpointTests`                         |
| AC-8          | the first Monday and the Sunday before, for each period; "All" has both                                 | `BodyChartEndpointTests`                         |
| AC-9          | `today` 31 May 2026: 28 February's week starts it, so Monday 23 February is in and the 22nd is out      | `BodyChartEndpointTests`                         |
| AC-10         | the current Sunday in, the Monday after out, both kinds                                                 | `BodyChartEndpointTests`                         |
| AC-11         | five empty lists; an unknown period, no period and no date are 400; year 1 and 9999 answer              | `BodyChartEndpointTests`                         |
| AC-12         | two users; 401 without a login                                                                          | `BodyChartEndpointTests`                         |
| AC-13         | weights whose average needs rounding, both endpoints compared                                           | `BodyChartEndpointTests`                         |
| AC-14         | the log test also asks for the chart; the contract's diff only adds                                     | `BodyEndpointTests`, OpenAPI check               |
| AC-15         | which lines are drawn; the rows' values, dates and changes                                              | `changes-card.spec.ts`                           |
| AC-16         | the nearest date; the rows for it, one line not started                                                 | `changes-format.spec.ts`, `changes-card.spec.ts` |
| AC-17, 18, 20 | the requests, the old lines meanwhile, a reload after a change, a failure and "Try again"               | `measures.spec.ts`                               |
| AC-19         | one entry, nothing in the period, nothing at all                                                        | `changes-card.spec.ts`                           |
| AC-20         | the deferred block in its error state: the message, the reload, the rows still there                    | `changes-card.spec.ts`                           |
| AC-21         | every point in the table, in English and Polish; the drawing is `aria-hidden`                           | `changes-card.spec.ts`                           |
| AC-22, 23     | the SVG's colours before and after a theme change; `animation` off; disposed and disconnected           | `changes-chart.spec.ts`                          |
| AC-24         | the build's output read by eye; the card's height with ECharts held back, then let through              | `npm run build`, `e2e/measures.spec.ts`          |
| AC-25         | the template's 36 weights and 12 sets; three weights and one set a week, for all 7 weekdays; five lines | `DemoTemplateTests`, `DemoAccountTests`          |
| AC-26         | both languages and themes; the iPad both ways up; a phone                                               | `e2e/measures.spec.ts`                           |
| AC-27         | the console on https://localhost, the local production stack                                            | manual, before the merge                         |
| AC-28         | both themes on the iPad, by eye and finger; the page still scrolls from the chart                       | manual, after the deploy                         |

`measures.spec.ts` holds the deferred block back (`DeferBlockBehavior.Manual`), so only `changes-chart.spec.ts` runs
ECharts. jsdom has no `ResizeObserver` and no layout: that spec replaces the one and sets the size.

## Order of work

Each step ends with every check passing.

1. **The week moves**: `BodyWeek` in the domain, used by `BodyWeightWeek`. No new behaviour; the existing API tests prove
   it.
2. **The rule**: cases, then `BodyChartRules` (AC-1 to 6).
3. **The endpoint**, the contract and the regenerated client (AC-7 to 14).
4. **The demo's entries** (AC-25).
5. **The card without the drawing**: tokens, texts, the second request, the switch, rows, messages and table (AC-15 to 21).
6. **The drawing**: `echarts`, `ChangesChart`, `@defer` with its placeholder (AC-22 to 24).
7. **Whole flow**: end-to-end tests, the scope and the notes, every check of both sides, then the local production stack
   (AC-26, 27).

## Deploy and risks

- **The chest replaces the neck** (added after the build, see the spec's decisions): stored neck values are deleted for
  good, and the previous image can't run on the new schema. Between the migration and the new API's start, the Measures
  page and the export fail for a moment.
- **Going back** to the old images needs the migration reverted first; the neck values don't come back.
- **An old tab** gets a 426 and the "new version" dialog.
- **An old tab after a later deploy**: the ECharts file has a hash in its name, and a deploy removes the old one. A tab
  that opens Measures only then gets a 404 for it (see Decisions, Q2).
- **173 kB more on the first visit to Measures**, cached for a year after that. The initial load is unchanged.
- **Scrolling over the chart on the iPad** is the one thing the trial couldn't show. If a swipe that starts on the chart
  doesn't scroll the page, `touch-action: pan-y` on its container is the first fix to try.
- **The first dates are crowded**: all lines start at 0%, so their markers overlap there. The rows still tell the values.
- **`echarts` pins `tslib` 2.3.0**, older than ours may be, so npm can install a second small copy. It ends up in the
  chart's file, not the first load.
- **A keyboard can't pick a date**; only a tap or a click can. A screen reader has the table. The spec doesn't ask for
  more, and buttons for the previous and next date could come later.

## Decisions

- 2026-12-23, Q1: the horizontal axis runs from the first point to the last one.
- 2026-12-23, Q2: the `@defer` block's `@error` shows "Couldn't draw the chart." with "Reload the page" (the `reloadPage`
  token), and the rows stay. Angular doesn't retry a failed `@defer`, and after a deploy only a reload can help.

## Open questions

None.
