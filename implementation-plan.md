# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 115). Later milestones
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

Tasks 1–79 and 81–113 (Milestones 0 to 3, Removing registration, Start page, Strava activities, Body measures, Measures
page, Progress charts, Chart improvements, FTP, Chart details on hover, Security headers, Measures chart periods, FTP
with weight, FTP chart in W/kg, Smoothed chart lines, Strava recording app, Yearly ride distances, Latest card: FTP, weight and
BMI, Footer, Top bar, Fitness, fatigue and form, Year on the Progress charts, Trends on the charts, Chart
defaults, All on the measures chart, All on the fitness chart, Top bar and footer always on screen, Lower buttons,
Year summary, Steps of activities on foot, Gym trainings stored once, Fitness chart without fatigue, Volume chart in kilograms,
Measures chart without its button, BMI ranges in a dialog, Total on the bike distances chart, Weight and
measures on separate charts, Total in the middle of the bike distances chart, Colours of the measures and bike
distances charts, Earlier years on the start page, Weights from Garmin, and Progression) are in `docs/history/completed-tasks.md`;
task 80 was removed. When every task of a milestone is ticked, move the milestone there.

New tasks go below, under the milestone they build.

## Routine changes from a session

- [ ] **114. Offer every routine change when finishing.** When the user changed what the routine holds during a session, the
      finish dialog asks whether to apply the changes to the routine, and applies those they choose. It already does this for
      swapped and extra exercises with a logged set; this task adds a changed number of sets on the routine's own exercises
      (4 sets done where the routine has 3), and presents all of them as one question. Asked for by the owner on 2026-12-28.
      Decide in the spec: what counts as a changed number of sets (recommended: sets the user added or removed, never sets
      merely left unlogged); whether skipping an exercise offers to remove it from the routine (recommended: no, a skip is
      for one day); whether set changes start ticked, as swaps and extras do; and whether the question stays in the finish
      dialog (recommended) or follows it.
      Watch for: the entry keeping its ID, so its history, prefill and progression stay; only the number of sets changing, not
      rest or ladder; a routine edited since the session started, or an entry gone from it; the routine's limit of 20 sets
      against a session's 30; the session finishing first, with "Try again" when only the routine fails; and no question when
      nothing changed.
      Scope: Session tracking (Mid-session changes, whose "one-off" sets rule this changes; finishing); Routines. Updated by
      this task.
      Design: `docs/design/screens/SessionScreen.jsx` (the finish dialog).
      Spec: `specs/114-routine-changes-from-session/`.
      Done when: unit tests cover a set added, a set removed, sets left unlogged, an entry gone from the routine and set changes
      saved together with a swap and an extra; component tests cover the offer, declining it, no offer without changes and a
      failed routine save; and an end-to-end test adds a set, accepts at the finish and starts the routine again with the new
      number of sets.
