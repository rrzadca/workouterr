---
task: 102
status: approved
---

# 102. No fatigue on the fitness chart

## Why

The first chart on the Progress page has a line for fatigue, which moves by a seventh of the way to each day's load. Over a long
period it swings so often that it becomes a band that hides the fitness, the number the chart is for (seen at the build of
task 96, and accepted then). The owner wants the chart without it (plan, task 102). This takes back part of task 91
(`project-scope.md`, Progress).

## Today

- **The card** (`FitnessCard`) draws three lines from `GET /api/progress/fitness`, a point a day: fitness (thick, the "square"
  colour), fatigue (thin, "circle") and form (dashed, "diamond"). They are also the legend, the first rows of the box, and
  the screen readers' table, which has every Sunday and the last day for each line.
- **The texts**: the title "Fitness, fatigue and form"; a subtitle saying that the numbers are estimates and need about six weeks to
  settle. Neither says what form is.
- **The axis** (`loadAxis`) fits every line drawn, and always 0. Fatigue is usually the highest, so it sets the top.
- **The rule** (`FitnessRules`, C# only): form is the shown fitness minus the shown fatigue. The API sends all three, and
  `fatigue` is a required field of the answer.
- **Elsewhere**: the hint of "Body details" in Settings says that the details are used "to estimate your fitness, fatigue and form on
  the Progress page". The privacy policy names fatigue twice, among the estimates the app works out.

## Behaviour

- The card has two lines, fitness and form. Fatigue is not in the drawing, the legend, the box or the screen readers' table.
- The box of a day has two numbers, then the day's sessions and activities with their loads, as today.
- Fitness and form have the same values as today on every day.
- The axis fits the two lines and 0, so the fitness fills more of the height when the fatigue was the highest.
- Form can't be above fitness, as the fatigue is never below 0. So its line never crosses the fitness, and touches it only
  when the fatigue is 0. It does swing as much as the fatigue did, below the fitness instead of across it.
- Both lines are solid: fitness thick, form thin, each in the colour it has today. Form was dashed.
- The card is titled "Fitness and form", "Kondycja i forma" in Polish.
- Its subtitle ends with what form is: "Form is your fitness minus the fatigue of the last days."; "Forma to kondycja
  pomniejszona o zmęczenie z ostatnich dni.".
- The hint of "Body details" in Settings says "… to estimate your fitness and form on the Progress page", and the same in Polish.
- The periods, the hint about the resting heart rate, and when the card isn't shown stay as they are.

**For clients**: nothing changes. The API still sends `fatigue`, so a tab left open keeps its three lines.

## Acceptance criteria

- **AC-1** Given an answer with fitness, fatigue and form, then the chart and the legend have two lines, "Fitness" and "Form"
  ("Kondycja", "Forma"), in this order, with the answer's values. _(web unit test)_
- **AC-2** Given the same, then fitness is thick and form thin, both solid, each in the colour it has today, in the chart and
  the legend. _(web unit test)_
- **AC-3** Given a fatigue above every fitness, then the axis ends at the first step above the highest fitness, and still goes
  down to the lowest form. _(web unit test)_
- **AC-4** Given a day with trainings, when it is tapped, then the box has its fitness, its form and the trainings with their
  loads, without the fatigue. _(web unit test)_
- **AC-5** Given three weeks of days, then the table has every Sunday and the last day for the two lines only. _(web unit test)_
- **AC-6** Then the card has the title and the subtitle above, in both languages. _(web unit test)_
- **AC-7** Then the hint of "Body details" names fitness and form, without fatigue, in both languages. _(web unit test)_
- **AC-8** Then the privacy policy and the terms are unchanged, and nobody is asked to accept them again. _(existing web unit
  tests, unchanged)_
- **AC-9** Then the domain cases, `FitnessRules` and the OpenAPI document are unchanged. _(existing domain and API tests; no diff
  under `api/` or `contracts/`)_
- **AC-10** Given a day with a session and a ride, when the first day is tapped, then the box has the two numbers and both loads,
  inside the card; and All shows the older training. In English and the light theme, and in Polish and the dark one, on an
  iPad-sized and a phone-sized viewport. _(end-to-end)_

## Out of scope

- Removing `fatigue` from the API's answer: open tabs need it, as their check of the answer requires the field.
- Calming the form (an average, or a point a week on All). If its swings disturb over many years, that is a task of its own.
- How fitness, fatigue, form and the loads are worked out, and the periods.
- More trainings in the box, or a lower card, now that the box has a row less.

## Decisions

From the plan (2026-12-26):

- The fatigue leaves the lines, the legend, the box and the table. Form is still fitness minus fatigue.
- Only the web app changes. The API still sends `fatigue`.

Found while reading the code (2026-12-26), with no choice left:

- `loadAxis` works from the lines it is given, so the axis follows without a change.

From the owner's answers (2026-12-26), all but Q3 as recommended:

- Q1: "Fitness and form", "Kondycja i forma". Rejected: "Fitness", which leaves out a line that is there.
- Q2: the subtitle says what form is, as its numbers are mostly below 0 while someone trains and the fatigue that explains
  them is gone. Rejected: no explanation.
- Q3: form becomes a solid line, and both lines keep their colours. Rejected: dashed, as recommended. It takes the thin stroke
  the fatigue had, so the two still differ by more than colour: 4 pixels against 1.5.
- Q4: the privacy policy and the terms stay as they are, as the fatigue is still worked out. Rejected: taking it out, which
  would hide an estimate the app makes and ask everyone to accept new texts.
- Q5: the hint in Settings no longer names the fatigue, as it isn't on the page the hint points to. Rejected: unchanged.

## Open questions

None.

## Scope changes

To `project-scope.md`, when built:

- **Progress → Fitness, fatigue and form** becomes **Fitness and form**, and the reference in Accounts → Body details follows. The
  fatigue is worked out but not shown since task 102; the API still sends it, for tabs left open.
  - "The three lines" become two, both solid, thick and thin; the box has the day's two numbers.
  - The card says what form is.
  - "Accepted: … the fatigue can hide the fitness" goes. In its place: form swings from day to day, but is never above the
    fitness.
- The privacy policy's entry stays as it is.

## Plan

A small task: the web app only, with no change to the API, its contract or the database.

**Approach.** Take `fatigue` out of `lineDrawings` in `FitnessCard`, and out of the chart it builds, and give form the stroke
`thin`. The legend, the box, the table
and the axis all come from these two, so they follow. Rejected: hiding the line in the shared `ChartCard`, which would leave
it in the axis and the table; and dropping the field in the API, which would break open tabs.

**Changes** (under `web/projects/workouterr/`)

- `src/app/features/progress/fitness-card/fitness-card.ts`: `lineDrawings`, `chart`, and the comments that speak of three.
- `public/i18n/en.json`, `pl.json`: the title, the subtitle and the hint of "Body details"; `progress.fitness.lines.fatigue` goes.
- `src/app/features/charts/` keeps its code: the three strokes stay, `thin` for the form and `dashed` for the trends.
- Comments in `progress.ts` and `chart-format.ts`.
- Notes: `web/CLAUDE.md` (Progress), `charts/CLAUDE.md` (it says that form is dashed), `docs/design/README.md` (two mentions).

**Tests**, changed first and seen failing, except the guards:

| Criterion | Test | Where |
| --------- | ---- | ----- |
| AC-1, AC-2 | "has the two lines in order, each with a stroke and a colour of its own…" | `fitness-card.spec.ts` |
| AC-3 | new: "fits the axis to the two lines, not to the fatigue" | `fitness-card.spec.ts` |
| AC-4 | "shows a tapped day's numbers and its trainings…" | `fitness-card.spec.ts` |
| AC-5 | "gives screen readers every Sunday and the last day…" | `fitness-card.spec.ts` |
| AC-6 | "says that it is an estimate, and how to improve it…", with the title; the tests that find the card by its title | `fitness-card.spec.ts`, `progress.spec.ts` |
| AC-7 | "shows the stored details", and the same hint in Polish | `body-details-card.spec.ts` |
| AC-8 | the texts about the estimates (guard) | `legal-page.spec.ts` |
| AC-9 | `FitnessTests`, `FitnessChartEndpointTests` (guards), and `git diff` | `api/tests/` |
| AC-10 | "charts fitness and form…", "shows the older training on All of the fitness"; the headings in the volume test | `e2e/progress.spec.ts` |

One end-to-end check needs care: it waits for a year of rows by counting 156 of them, 52 Sundays for three lines. With two
lines that is 104.

**Order**: the card's tests, the card and its texts; the hint in Settings; the end-to-end tests; the scope
and the notes. Each step ends with the unit tests passing.

**Deploy and risks**: no migration or configuration, and a tab left open works on. By hand at the build: the look of All over
several years, as the form still swings, and how
well the thin line is told from the thick one in both themes.
