---
task: 109
status: approved
---

# 109. Orange waist, and new colours for the rides

## Why

The owner wants the waist in orange on "Measures over time", and on "Bike distances" the ride in blue, the gravel ride in orange and the
mountain bike ride in red (plan, task 109). Every other line was to keep its colour; the colour check says one more has to change (Decisions, Q1).

## Today

- **A look** (`line-looks.ts`) is a colour token, its Tailwind class and a marker. The six looks and their tokens are named after the marker
  (`--chart-circle`, …) and shared by every chart, so a new value for `--chart-circle` would also recolour the weight, the walks and a volume line.
- **Who uses them**:

| Look     | Light / dark, reads as                  | Measures page | Bike distances        | Other charts               |
| -------- | --------------------------------------- | ------------- | --------------------- | -------------------------- |
| circle   | `#b8325f` / `#d24d75`, rose             | weight        | **ride**              | walks, volume              |
| square   | `#3c41ae` / `#5863d3`, indigo           | chest         | **gravel ride**       | hikes, volume, fitness     |
| triangle | `#2098db` / `#20a7ba`, light blue, cyan | arm           | **mountain bike ride** | runs, volume              |
| diamond  | `#5ea529` / `#20b339`, bright green     | **waist**     | e-mountain bike ride  | volume, form               |
| pin      | `#455c01` / `#3b793f`, dark green       | leg           | virtual ride          | volume                     |
| star     | `#944dd3` / `#b974fd`, purple           | FTP           | e-bike ride           | volume                     |

- The drawing, the legend and the box all read the line's look, so one change reaches the three. None of the four lines has a trend: only
  the weight, the FTP and the rides by year do.
- **The colour check** was done by hand at tasks 72 and 74 and only its result written down. No test repeats it.

## Behaviour

- On "Measures over time" the waist is orange. The chest, the arm and the leg are as before.
- On "Bike distances" the ride is blue, the gravel ride orange and the mountain bike ride red. The e-mountain bike ride goes from green to the
  light blue the mountain bike ride had (Q1). The virtual ride, the e-bike ride and the bars are as before.
- A line has the same colour in the drawing, the legend and the box, and its own value in each theme.
- Every line keeps its marker, its width and its place in the legend.
- The weight, FTP, volume, fitness, "Walking and running distances" and "Bike distance by year" charts look as before.

## Acceptance criteria

- **AC-1** Given the measures chart, then the waist has the orange token and the diamond, and the chest, arm and leg their present
  colours and markers, in the legend and in what the drawing gets. _(web unit test)_
- **AC-2** Given all six kinds of rides, then the ride is blue with the circle, the gravel ride orange with the square, the mountain bike ride
  red with the triangle and the e-mountain bike ride light blue with the diamond, while the virtual and e-bike rides keep their looks.
  _(web unit test)_
- **AC-3** Given a point tapped on either chart, then each row of the box has its line's colour, the one in the legend. _(web unit test)_
- **AC-4** Given a look with another colour, then only its token and class change, not its marker; and the six shared looks keep
  their tokens, classes and markers. _(web unit test)_
- **AC-5** Given walks, hikes and runs, then they keep the circle's, square's and triangle's looks. The present tests of the weight, FTP,
  volume, fitness and yearly charts pass unchanged. _(web unit tests)_
- **AC-6** Given each of the two charts, in each theme, then every pair of its lines' colours as the browser shows them is at least 15 apart for normal
  vision and 8 for protanopia and deuteranopia, and each colour has a contrast of at least 3:1 with the card. _(end-to-end, Q3)_
- **AC-7** Given both charts on an iPad and a phone, in English and the light theme and in Polish and the dark one, then the drawn lines have the
  legend's colours. _(end-to-end)_
- **AC-8** The red doesn't read as an error, and the four colours look like their names, in both themes. _(manual: a matter of taste, checked by the
  owner in the browser at the build's review)_

## Out of scope

- The colours of every other chart, the markers, the widths, and the bars.
- The rare blue-yellow colour blindness (tritanopia). As today, the markers cover it: today's worst pair is at 5.8 in the light theme and 2.7 in the
  dark one; with the new colours the worst on the two charts is about 7 and 6.
- Contrast of the lines against the bars behind them, which is below 3:1 for some lines today too.

## Decisions

- 2026-12-27 (the plan): the waist and the gravel ride are orange, the ride blue, the mountain bike ride red; markers stay; the web app alone changes.
- 2026-12-27 (the plan's recommendation): new tokens named after their colours, `--chart-orange`, `--chart-red` and `--chart-blue`, used by these lines only. Rejected: new
  values for the present tokens, which recolour other charts.
- 2026-12-27 (the plan's recommendation): the blue is new, not the triangle's, which is cyan in the dark theme.
- 2026-12-27: **how the check works**, written down so it can be repeated. The distance between two colours is measured in OKLab (× 100), a
  colour space where equal distances look about equally different; the colour blindnesses are simulated by the matrices of Machado, Oliveira and Fernandes (2009) at full
  severity. The limits are 15 for normal vision and 8 for the two others. Today's six colours pass at 16.4 and 8.7 (light) and 17.2 and 9.1 (dark).
- 2026-12-27, Q1: the e-mountain bike ride takes the light blue that the mountain bike ride leaves (the triangle's colour, with its own diamond). With
  deuteranopia its green and the gravel ride's orange look nearly the same: of the oranges tried, the best reaches 5.3 in the light theme and 7.1 in the dark
  one, where 8 is needed, and what passes in the light theme is a dark brown. It departs from the plan's "every other line keeps its colour". Accepted: for a while
  the light blue may be read as the mountain bike ride. Rejected: a new teal (one more token, its contrast only just 3:1 in the light theme); keeping the
  green (the pair fails the check); another colour for the gravel ride.
- 2026-12-27, Q2: the values below, with the owner's last word on screen at the build's review (AC-8). The light red is a crimson, kept away from the error red
  (`#d64545`).

| Token            | Light     | Contrast | Dark      | Contrast | Lines              |
| ---------------- | --------- | -------- | --------- | -------- | ------------------ |
| `--chart-orange` | `#f06410` | 3.2:1    | `#f0741a` | 5.4:1    | waist, gravel ride |
| `--chart-red`    | `#bd0b37` | 6.4:1    | `#d71908` | 3.0:1    | mountain bike ride |
| `--chart-blue`   | `#1b5c9f` | 6.8:1    | `#4270cc` | 3.3:1    | ride               |

  The closest pairs:

| Chart    | Theme | Normal vision (15)           | Colour-blind (8)                       |
| -------- | ----- | ---------------------------- | -------------------------------------- |
| Bike     | light | ride / e-mountain bike, 18.1 | mountain bike / virtual, 8.1           |
| Bike     | dark  | gravel / mountain bike, 15.5 | mountain bike / virtual, 8.6           |
| Measures | light | chest / arm, 23.0            | waist / leg, 13.7                      |
| Measures | dark  | arm / leg, 19.1              | waist / leg, 9.3                       |

- 2026-12-27, Q3: the check becomes an end-to-end test, which reads the legend's colours from the browser, as the margins are small (8.1 where 8 is needed) and
  can't be judged by eye. Rejected: by hand, as before.

## Open questions

None.

## Scope changes

To `project-scope.md`, when built:

- **Body measures → Weight over time and Measures over time**: "The weight is a thicker rose line, the measures thinner blues and greens" becomes "The weight is a thicker
  rose line; the measures are thinner: the chest indigo, the arm light blue, the waist orange (task 109, 2026-12-27; green before) and the leg dark green".
- **Progress → Distance charts**, the entry "A sport always has the same colour and marker": add "On 'Bike distances' the ride is blue, the gravel ride orange, the mountain
  bike ride red and the e-mountain bike ride light blue (task 109, 2026-12-27), the virtual ride dark green and the e-bike ride purple".

## Plan

A small task: the web app only, with no change to the API, its contract or the database.

**Approach.** A look stays the pair of a colour and a marker, and a line may now take its marker from one look and its colour from elsewhere. A helper in
`line-looks.ts` returns the look with another token and class. The new colours stay out of `lineLooks`: the volume chart takes its looks from that list by place, so an
entry more would change what it can draw. The class names are written whole, as Tailwind only generates the classes it finds as text in the source.

**Changes** (under `web/projects/workouterr/src/`, unless said otherwise)

- `styles/tokens.css`: the three tokens in both themes, their `--color-chart-*` in `@theme inline`, and the comment that says each is named after its marker.
- `app/features/charts/line-looks.ts`: the three colours, the helper, and the comment at the top.
- `app/features/measures/chart-lines.ts`: the waist.
- `app/features/progress/distance-card/distance-lines.ts`: the four rides.
- `web/e2e/`: the helper for the distances, and the tests.
- `app/features/charts/CLAUDE.md`: the new colours and how the check works. `project-scope.md`: the edits above.

**Tests**, written first and seen failing, except the guards:

| Criterion     | Test                                                                          | Where                                               |
| ------------- | ----------------------------------------------------------------------------- | --------------------------------------------------- |
| AC-1          | "names every line under the chart, with its colour and marker", and the lines the drawing gets | `measures-chart-card.spec.ts`      |
| AC-2, AC-5    | "has a line for every kind of ride" and "has all six kinds of rides, and the walks, hikes and runs", with the tokens | `distance-card.spec.ts` |
| AC-3          | new: the box's markers have the legend's classes                              | `measures-chart-card.spec.ts`, `distance-card.spec.ts` |
| AC-4          | new: a look with another colour; the present test of the six looks            | `line-looks.spec.ts` (new), `lines-chart.spec.ts`   |
| AC-5 (guard)  | the other charts' tests, untouched                                            | their specs                                         |
| AC-6, AC-7    | new: the colours of both charts, once per language and theme                  | `e2e/measures.spec.ts`, `e2e/progress.spec.ts`      |

**Order**: the unit tests, seen failing; the tokens, the helper and the two lists; the end-to-end tests, run once with today's green to see AC-6 fail for the
right pair; the scope and the notes; then `npm run lint`, `npm run build`, `npm test -- --watch=false` and `npm run e2e`.

**Deploy and risks**

- No migration, and nothing to do on the server. A tab left open keeps the old colours until it is reloaded.
- The user has to learn the colours again; the legend names them.
- No session screen is touched, so `/ipad-check` isn't due.
