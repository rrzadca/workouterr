# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 123). Later milestones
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

Tasks 1–79, 81–114, 120 and 121 (Milestones 0 to 3, Removing registration, Start page, Strava activities, Body measures, Measures
page, Progress charts, Chart improvements, FTP, Chart details on hover, Security headers, Measures chart periods, FTP
with weight, FTP chart in W/kg, Smoothed chart lines, Strava recording app, Yearly ride distances, Latest card: FTP, weight and
BMI, Footer, Top bar, Fitness, fatigue and form, Year on the Progress charts, Trends on the charts, Chart
defaults, All on the measures chart, All on the fitness chart, Top bar and footer always on screen, Lower buttons,
Year summary, Steps of activities on foot, Gym trainings stored once, Fitness chart without fatigue, Volume chart in kilograms,
Measures chart without its button, BMI ranges in a dialog, Total on the bike distances chart, Weight and
measures on separate charts, Total in the middle of the bike distances chart, Colours of the measures and bike
distances charts, Earlier years on the start page, Weights from Garmin, Progression, Routine changes from a session, and History by week)
are in `docs/history/completed-tasks.md`; task 80 was removed, and so were tasks 115–119, the Garmin watch app (2026-12-30:
the owner won't use it). When every task of a milestone is ticked, move the milestone there.

New tasks go below, under the milestone they build.

## Next training details

Asked for by the owner on 2027-01-01: see what the upcoming training holds before starting it.

- [ ] **122. Next training's exercises in a dialog.** The start page's card with the plan's suggestion gets a button that opens
      the next training in a dialog: its exercises in order, each with its number of sets and its target (weight × reps, or
      what its metrics have). Nothing is started or saved by looking.
      First, without any change for the user, the start page's two sections become components of their own, beside the week
      and "This year" cards: the session in progress, and the next training (the plan's suggestion).
      The targets are those the session would start with: `GET /api/sessions/start/{routineId}` already answers them
      (progression and prefill stay in C#), so no API change is expected.
      Decide in the spec: what opens the dialog (recommended: a "Details" button beside Start, not a tap on the whole card);
      what "volume" shows (recommended: sets and target for each exercise, and the training's planned weight, Σ sets ×
      weight × reps, at the top, left out when no exercise has weight and reps); whether the last time's numbers are shown
      too (recommended: no, the session screen has them); whether the dialog has its own Start (recommended: yes, the same
      start as the card's); and whether the session in progress gets a dialog too (recommended: no, Resume shows it).
      Watch for: an exercise never done before, with no target yet; exercises without weight or reps (TIME, WEIGHT + TIME,
      REPS); weights computed exactly, never as plain numbers; the dialog showing the same targets as the session started
      from it; a failed load with "Try again"; a start that fails, or finds a session in progress, from inside the dialog; a
      long routine scrolling with the buttons in reach, on the iPad and on a phone; focus returning to the button; and the
      card following the rotation after an edit or a delete in the week card, as now.
      Scope: Training plans; Session tracking (the start page; Prefill). Updated by this task.
      Design: `docs/design/screens/StartScreen.jsx` (the card); the dialog isn't in the mockups: built from task 120's
      details dialog.
      Spec: `specs/122-next-training-details/`.
      Done when: the start page's existing tests pass after the split; component tests cover the exercises with their targets,
      one without a target, each kind of metrics, a failed load and starting from the dialog; and an end-to-end test opens
      the dialog from the start page, sees the targets, starts the training and finds the same ones in the session.
