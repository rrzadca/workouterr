# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 109). Later milestones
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

Tasks 1–79 and 81–107 (Milestones 0 to 3, Removing registration, Start page, Strava activities, Body measures, Measures
page, Progress charts, Chart improvements, FTP, Chart details on hover, Security headers, Measures chart periods, FTP
with weight, FTP chart in W/kg, Smoothed chart lines, Strava recording app, Yearly ride distances, Latest card: FTP, weight and
BMI, Footer, Top bar, Fitness, fatigue and form, Year on the Progress charts, Trends on the charts, Chart
defaults, All on the measures chart, All on the fitness chart, Top bar and footer always on screen, Lower buttons,
Year summary, Steps of activities on foot, Gym trainings stored once, Fitness chart without fatigue, Volume chart in kilograms,
Measures chart without its button, BMI ranges in a dialog, Total on the bike distances chart, and Weight and
measures on separate charts) are in `docs/history/completed-tasks.md`;
task 80 was removed. When every task of a milestone is ticked, move the milestone there.

New tasks go below, under the milestone they build.

## Total in the middle of the bike distances chart

- [ ] **108. Total in the middle of "Bike distances".** In the header of the "Bike distances" card on the Progress page the
      total ("All rides", "1,234.5 km") stands in the middle of the card. The header gets three columns of equal width: the
      title aligned to the left, the total centred, the switch of periods and the select of a year aligned to the right.
      Today the columns are as wide as what is in them and the total is aligned to the right (task 106).
      The web app alone changes: the header's grid in `ChartCard`, which only a chart with a total uses.
      Decide in the spec: how the switch and the select fit in a third of the card, as on an iPad in landscape the header is
      614 px wide, a third of it about 197, and the two side by side take 326 (recommended: the select under the
      switch there, both aligned to the right, and side by side where the card is wide enough; else the columns can't be
      equal); where the subtitle stands (recommended: under the three, over the whole width, as now); and what a card too
      narrow for three columns does, as in portrait and on a phone (recommended: as now, the title and the total in the
      first row, with the total at the right edge, and the switch under them).
      Watch for: the switch in Polish, whose names may be wider than a third; the header's height, 70 px in landscape
      today, which a select under the switch adds to; a total of five digits ("12,345.6 km"), which must stay on one line; a
      year without a ride, where the total's place stays empty and nothing may move; the order for screen readers, which
      stays; and the other charts, whose header must not change.
      Scope: Progress (Distance charts). Updated by this task.
      Design: not in the mockups; built from the existing chart (`docs/design/README.md`).
      Spec: `specs/108-centred-bike-total/`.
      Done when: an end-to-end test measures the header on an iPad in landscape: three columns of equal width, the total's
      middle on the card's, the title at the left edge and the switch at the right one, in both languages; nothing
      overflows or moves with another period or a year without a ride; the narrow layout holds in portrait and on a phone;
      the other charts' headers are unchanged; and the end-to-end tests pass, in both themes and languages, on an
      iPad-sized and a phone-sized viewport.
