# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 130). Later milestones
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

Tasks 1–79, 81–114 and 120–128 (Milestones 0 to 3, Removing registration, Start page, Strava activities, Body measures, Measures
page, Progress charts, Chart improvements, FTP, Chart details on hover, Security headers, Measures chart periods, FTP
with weight, FTP chart in W/kg, Smoothed chart lines, Strava recording app, Yearly ride distances, Latest card: FTP, weight and
BMI, Footer, Top bar, Fitness, fatigue and form, Year on the Progress charts, Trends on the charts, Chart
defaults, All on the measures chart, All on the fitness chart, Top bar and footer always on screen, Lower buttons,
Year summary, Steps of activities on foot, Gym trainings stored once, Fitness chart without fatigue, Volume chart in kilograms,
Measures chart without its button, BMI ranges in a dialog, Total on the bike distances chart, Weight and
measures on separate charts, Total in the middle of the bike distances chart, Colours of the measures and bike
distances charts, Earlier years on the start page, Weights from Garmin, Progression, Routine changes from a session, History by week,
Next training details, Link to Strava, and Activity recordings) are in `docs/history/completed-tasks.md`; task 80 was removed, and so were tasks 115–119, the Garmin watch app (2026-12-30:
the owner won't use it). When every task of a milestone is ticked, move the milestone there.

New tasks go below, under the milestone they build.

## Training volume chart

Asked for by the owner on 2027-01-01: see how much weight each training session lifted, over time.

- [ ] **129. Sessions volume chart.** The Progress page's "Volume" chart is renamed to "Exercises volume" ("Objętość ćwiczeń"),
      with nothing else about it changed. A new chart beside it, "Sessions volume" ("Objętość treningów"), shows the weight
      lifted in each finished training session: Σ weight × reps of all its logged sets, in kg, on an axis from 0. It counts every
      exercise, also those without "Show in progress", so it isn't the sum of the other chart's lines.
      The number is the one the history and the details dialog already show as "Weight lifted" (task 121): one rule for all.
      Decide in the spec: lines or bars, and whether routines are told apart (recommended: a line for each routine, as a leg day
      and an arm day lift very different weights and one line would jump between them); a point (recommended: one session, two
      on the same day being two points, if the shared chart can draw them; otherwise the day's sum for a routine); the periods
      (recommended: as on the exercises chart: 3 months at first, 1 year and a picked year); the box of a marked date
      (recommended: the routine, the weight lifted and the change since the first point shown); and its place
      (recommended: right above "Exercises volume", the whole before its parts).
      Watch for: a session that lifted nothing (only TIME, REPS or WEIGHT + TIME sets), which has no point; a session in
      progress, left out; renamed, archived and deleted routines; more routines than the chart has colours; the session's own
      local date; weights computed exactly, in C#; another user's sessions; the new endpoint being an addition, with
      `/api/progress/volumes` unchanged; and the tests that find the card by its old title (`progress.spec.ts`, and
      `progress.spec.ts` and `demo.spec.ts` in `web/e2e/`).
      Scope: Progress → Volume chart, Picking a year. Updated by this task.
      Design: `docs/design/README.md` (Progress page); the chart isn't in the mockups: built from the exercises chart's card.
      Spec: `specs/129-sessions-volume-chart/`.
      Done when: the old chart has its new name in both languages; domain cases and API tests cover several routines, two sessions
      on one day, a session without weight, one in progress, a picked year and another user's sessions; component tests cover the
      chart, its box, no sessions and a failed load; and an end-to-end test finishes a session and sees the same weight on the
      chart as in its details.
