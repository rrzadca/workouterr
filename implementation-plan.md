# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 83). Later milestones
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

Tasks 1–79 and 81 (Milestones 0 to 3, Removing registration, Start page, Strava activities, Body measures, Measures
page, Progress charts, Chart improvements, FTP, Chart details on hover and Security headers) are in
`docs/history/completed-tasks.md`; task 80 was removed. When every task of a milestone is ticked, move the milestone
there.

New tasks go below, under the milestone they build.

## Measures chart periods

- [ ] **82. First periods on the Measures page.** "Changes over time" opens on 3 months and the FTP chart on All
      (2026-12-23); both open on 1 year since task 78. The charts on the Progress page stay on 1 year.
      Web only: the periods each chart offers don't change, only the one it opens on. `firstPeriod`
      (`features/charts/chart-periods.ts`) is shared by every chart today, so the two Measures charts need their own.
      Watch for: the tests and the demo that expect 1 year at first on this page (`measures.spec.ts`, the cards' specs,
      `e2e/measures.spec.ts`, `e2e/demo.spec.ts`), and the notes that say every chart opens on 1 year
      (`features/charts/CLAUDE.md`, and Progress in the scope).
      Scope: Body measures (Changes over time, FTP chart); Progress (Periods).
      Design: no new UI.
      Spec: `specs/082-measures-first-periods/`.
      Done when: component tests see the Measures page ask for 3 months of changes and all FTP results first, with those
      periods picked in the switches, and the Progress charts still ask for 1 year; and the end-to-end tests pass.
