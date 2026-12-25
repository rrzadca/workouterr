# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 88). Later milestones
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

Tasks 1–79 and 81–86 (Milestones 0 to 3, Removing registration, Start page, Strava activities, Body measures, Measures
page, Progress charts, Chart improvements, FTP, Chart details on hover, Security headers, Measures chart periods, FTP
with weight, FTP chart in W/kg, Smoothed chart lines and Strava recording app) are in `docs/history/completed-tasks.md`;
task 80 was removed. When every task of a milestone is ticked, move the milestone there.

New tasks go below, under the milestone they build.

## Yearly ride distances

- [ ] **87. Total bike distance per year.** A new chart on the Progress page, under "Bike distances": one bar per calendar
      year, with the distance of all the user's rides together in that year (2026-12-25).
      The rides are those of the bike chart (`BikeLines` in `DistanceChartEndpoints.cs`), from the same stored activities,
      by local start date, with the same rounding. It covers the whole history, so it has no period switch.
      The API adds up the years: the rule test-first through the `domain-rule` skill, the endpoint through the
      `api-change` skill. No schema change.
      Decide in the spec: whether virtual and e-bike rides count (recommended: yes, as in "All rides"); whether a year
      without a ride between two others is a 0 (recommended: yes); how the current, unfinished year is shown
      (recommended: the last bar, with what is in it so far, named as such in the box); whether each bar has its km
      written on it; and whether a user with rides in only one year sees the chart.
      Watch for: `ChartCard` and `LinesChart`, which expect a period, a date axis of days and a line beside the bars;
      `DistanceStep`, where a new value must not reach the answers older clients read; and the demo, whose activities
      cover one year, so it has two bars at most.
      Scope: Progress (Distance charts); Accounts (demo).
      Design: not in the mockups; built from the bike chart's bars and the existing cards (`docs/design/README.md`).
      Spec: `specs/087-yearly-ride-distances/`.
      Done when: domain cases cover the totals against hand-computed ones (rides on December 31 and January 1, an empty
      year, the current year, rounding, none); API tests cover every kind of ride, walks and runs left out, a ride near
      midnight counted on its local date, and that a user never sees another's; component tests cover the bars, the box,
      and a user without rides, who doesn't see the chart; and the end-to-end tests pass, in both themes and languages,
      on an iPad-sized and a phone-sized viewport.
