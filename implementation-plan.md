# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 95). Later milestones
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

Tasks 1–79 and 81–93 (Milestones 0 to 3, Removing registration, Start page, Strava activities, Body measures, Measures
page, Progress charts, Chart improvements, FTP, Chart details on hover, Security headers, Measures chart periods, FTP
with weight, FTP chart in W/kg, Smoothed chart lines, Strava recording app, Yearly ride distances, Latest card: FTP, weight and
BMI, Footer, Top bar, Fitness, fatigue and form, Year on the Progress charts, and Trends on the charts) are in
`docs/history/completed-tasks.md`; task 80 was removed. When every task of a milestone is ticked, move the milestone there.

New tasks go below, under the milestone they build.

## Chart defaults

- [ ] **94. Open the charts on 3 months, and list the latest year first.** "Fitness, fatigue and form", "Volume" and the
      FTP chart open on 3 months; the first two open on 1 year today, the FTP chart on All. "Changes over time" already
      opens on 3 months (task 82) and stays so. In the select of years on the Progress charts the current year comes
      first, then each one before it, down to the oldest.
      Decide in the spec: the periods of the FTP chart, which has no 3 months today (recommended: 3 months, 1 year and
      All, as older results would otherwise be out of reach); what it shows with no result in the last 3 months, which
      will be common with a few tests a year (recommended: the message it has for an empty period, with the switch to
      pick a longer one); whether the two charts of distances stay on 1 year (recommended: yes, they weren't asked for,
      and their months say more than 13 weeks); where "Year", the choice of none, stands (recommended: first, as now);
      and where the years are turned round (recommended: in the browser, so the API's answer stays as it is).
      Watch for: `usualFirstPeriod` and `ChartChoice`, shared by the fitness and volume charts with the distance charts;
      the FTP trend, which needs three results, so it will seldom show at first; the FTP chart's message for results
      without a weight; three periods in the card's header on a phone; "Bike distance by year", whose bars stay oldest
      to latest; and the tests, the demo's among them, that count on 1 year, on All or on the order of the years.
      Scope: Progress (Picking a year; Fitness, fatigue and form; Volume chart; Distance charts); Body measures (Changes
      over time, FTP chart). The first periods, the FTP chart's periods and the order of the years are updated by this
      task.
      Design: not in the mockups; built from the existing charts (`docs/design/README.md`).
      Spec: `specs/094-chart-defaults/`.
      Done when: component tests cover the first period of every chart, the periods of the FTP chart, an FTP chart with
      nothing in 3 months, and the order of the years; and the end-to-end tests pass, in both themes and languages, on
      an iPad-sized and a phone-sized viewport.
