# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 105). Later milestones
are coarser and get split further when they're reached.

Each task is built from its spec in `specs/<number>-<name>/` (`specs/README.md`), named on its **Spec** line. Each
task names the **Scope** sections to read first (`Section → part` points to a bullet or heading inside it) and,
for UI, the **Design** files. A task that adds a command (build, test, lint, generate, check) also adds it to the
Commands section of the matching `CLAUDE.md`.

## Repository layout

```
api/                          .NET, self-contained
  CLAUDE.md                   API conventions and commands
  global.json                 SDK pin
  Directory.Build.props       nullable, warnings as errors
  Workouterr.slnx
  src/Workouterr.Api/         Minimal API, EF Core, Identity, CLI commands (`dotnet run -- <command>`)
    Features/                 one folder per feature: endpoints, requests, entities, services
    Infrastructure/           what every feature shares: persistence, diagnostics, OpenAPI, JSON, CLI
  src/Workouterr.Domain/      pure domain rules (progression, prefill, pre-select, rotation, records, charts)
  tests/Workouterr.Domain.Tests/
  tests/Workouterr.Api.Tests/ WebApplicationFactory + Testcontainers PostgreSQL (Features/, Infrastructure/)
web/                          Angular workspace, self-contained
  CLAUDE.md                   Angular conventions and commands
  angular.json, package.json, .nvmrc
  projects/workouterr/        the app; src/app/ holds:
    features/                 one folder per page or area
    core/                     app-wide services: api, auth, diagnostics, i18n, theme; icons and plain helpers (utils/)
    layout/                   shell and app-level dialogs
  projects/domain/            TypeScript domain rules the live session runs (pre-select, decimals)
  projects/api-client/        generated TypeScript types and zod schemas (orval), never edited by hand
  e2e/                        Playwright (WebKit, iPad viewport)
contracts/                    what api and web share
  openapi/workouterr.json     written by api, read by web, committed
  domain-cases/               JSON test cases run by the C# and TypeScript domain tests
deploy/                       Dockerfiles, compose.yaml, compose.dev.yaml, compose.e2e.yaml, Caddyfile, deploy.sh
.github/workflows/ci.yml      checks on pull requests, deploy after a merge into main
specs/                        one folder per task: spec.md (what and why), plan.md (how)
docs/                         design reference (`docs/design/`), server setup, iPad checklist,
                              completed plan tasks (`docs/history/`)
```

## Completed

Tasks 1–79 and 81–101 (Milestones 0 to 3, Removing registration, Start page, Strava activities, Body measures, Measures
page, Progress charts, Chart improvements, FTP, Chart details on hover, Security headers, Measures chart periods, FTP
with weight, FTP chart in W/kg, Smoothed chart lines, Strava recording app, Yearly ride distances, Latest card: FTP, weight and
BMI, Footer, Top bar, Fitness, fatigue and form, Year on the Progress charts, Trends on the charts, Chart
defaults, All on the measures chart, All on the fitness chart, Top bar and footer always on screen, Lower buttons,
Year summary, Steps of activities on foot, and Gym trainings stored once) are in `docs/history/completed-tasks.md`;
task 80 was removed. When every task of a milestone is ticked, move the milestone there.

New tasks go below, under the milestone they build.

## Fitness chart without fatigue

- [ ] **102. No fatigue on the fitness chart.** The first chart on the Progress page loses its fatigue line, which over a
      long period hides the fitness, and keeps the lines of fitness and form. Fatigue also leaves the legend, the box and
      the screen readers' table. Form is still fitness minus fatigue, so the rule in `FitnessRules` and its cases don't
      change, and the API still sends `fatigue`, for tabs left open: the web app alone changes.
      Decide in the spec: the card's new title (recommended: "Fitness and form", "Kondycja i forma" in Polish); whether
      the card says what form is, as the number it is worked out from is no longer shown (recommended: yes, a few words
      in the subtitle); whether the two lines keep their colours and strokes (recommended: yes); and whether the privacy
      policy and the terms still name fatigue (recommended: yes, as it is still worked out, so the texts keep their date
      and nobody has to accept them again).
      Watch for: the hint in Settings' "Body details", which names fatigue too; the axis, which now fits two lines; and
      the tests that find the card by its title or count its lines, in `progress.spec.ts` of both the app and `e2e/`.
      Scope: Progress (Fitness, fatigue and form). Updated by this task.
      Design: not in the mockups; built from the existing chart (`docs/design/README.md`).
      Spec: `specs/102-no-fatigue-line/`.
      Done when: component tests cover the legend, the box and the table with fitness and form alone, for an answer that
      still has the fatigue; the domain cases and the contract are unchanged; and the end-to-end tests pass, in both
      themes and languages, on an iPad-sized and a phone-sized viewport.

## Volume chart in kilograms

- [ ] **103. Volume in kg on the volume chart.** The lines of the volume chart on the Progress page show each day's volume in
      kg (Σ weight × reps of the logged sets, as now) instead of the change in percent. For each exercise the box gives
      what was lifted as weight × reps × sets ("60 kg × 10 reps × 3 sets", today "60 kg × 3 sets"), the day's volume, and
      the change in percent since the line's first point, which stays. The screen readers' table has the same.
      The API already sends `volume` and `changePercent`; the reps are new: an optional field (`api-change` skill), worked
      out in `VolumeChartRules`, cases first (`domain-rule` skill). Existing fields stay, for tabs left open.
      Decide in the spec: what the box says when the sets of the heaviest weight had different reps (recommended: list
      them in the order done, "60 kg × 10, 8, 6 reps", so the API sends the reps of each of those sets); whether lighter
      sets are named (recommended: no, though the volume counts them, so it can be more than the numbers beside it);
      whether the axis starts at 0 (recommended: yes, as on the distance charts); and how the volume is rounded in the
      box (recommended: whole kg, the API's value staying exact).
      Watch for: exercises of very different volumes now share one axis in kg, so the lines of the light ones lie low and
      look flat, which the percentages avoided: accept it in the spec or choose another way; the longer rows of the box,
      which must stay inside the drawing on a phone with every line shown (`expectBoxInsideCard`); `changeScale`, which the
      Measures chart still uses, so the volume gets a scale of its own; the card's subtitle, which speaks of the change
      since the first day; and `e2e/demo.spec.ts`, which looks for "kg × 3 sets" in both languages.
      Scope: Progress (Volume chart). Updated by this task.
      Design: not in the mockups; built from the existing chart (`docs/design/README.md`).
      Spec: `specs/103-volume-in-kg/`.
      Done when: the domain cases cover equal and different reps, a lighter set beside the heaviest, a set of 0 reps and
      two sessions on one date; an API test covers the new field; component tests cover the axis in kg, the box and the
      table with what was lifted, the volume and the change, and an answer without the new field; and the end-to-end tests
      pass, in both themes and languages, on an iPad-sized and a phone-sized viewport.

## Measures chart without its button

- [ ] **104. No "Last added measures" button.** The header of "Changes over time" on the Measures page loses the button "Last
      added measures" ("Ostatnio dodane pomiary"), and keeps the title and the switch of periods. The lists of the last
      added weights and FTP results stay, opened from their tiles. The web app alone changes: the API still sends the
      last measures entries and deletes one, for tabs left open.
      Decide in the spec: how a mistyped measures entry is corrected, as the button is the only way to the list where one
      is deleted (recommended: by adding the right values on the same date, as the entry added later already wins, measure
      by measure; accepted that an entry on a wrong date, or a measure that shouldn't be there, then stays. The other way
      is to open the list from another place); and, with that, whether the measures' list and their delete leave the web
      app's code (recommended: yes, as nothing opens them).
      Watch for: `EntriesDialog` and `DeleteEntryDialog`, shared with the weights and the FTP; the focus after the list
      closes (`focusEntriesButton`); the `chartAction` slot of the shared `ChartCard`, which no other chart uses; the
      text `measures.body.recent` in both languages; and `e2e/measures.spec.ts`, which opens the list, deletes from it
      and checks the button's place in the header.
      Scope: Body measures (One card, Changes over time). Updated by this task.
      Design: not in the mockups; built from the existing chart (`docs/design/README.md`).
      Spec: `specs/104-no-last-measures-button/`.
      Done when: component tests cover the header without the button, with and without measures entries; the lists of
      weights and FTP results still open, delete and give the focus back; the contract is unchanged; and the end-to-end
      tests pass, in both themes and languages, on an iPad-sized and a phone-sized viewport.
