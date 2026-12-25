# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 93). Later milestones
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

Tasks 1–79 and 81–91 (Milestones 0 to 3, Removing registration, Start page, Strava activities, Body measures, Measures
page, Progress charts, Chart improvements, FTP, Chart details on hover, Security headers, Measures chart periods, FTP
with weight, FTP chart in W/kg, Smoothed chart lines, Strava recording app, Yearly ride distances, Latest card: FTP, weight and
BMI, Footer, Top bar, and Fitness, fatigue and form) are in `docs/history/completed-tasks.md`;
task 80 was removed. When every task of a milestone is ticked, move the milestone there.

New tasks go below, under the milestone they build.

## Year on the Progress charts

- [ ] **92. Pick a year on the Progress charts.** Every chart on the Progress page gets a select with the calendar
      years, from the year of the user's oldest activity to the current one. Picking a year shows that year's values,
      January to December, in place of the last 3 months or 1 year. Today anything older than a year is on no chart but
      "Bike distance by year". Each chart keeps its own choice, as with the periods. The API works the values out,
      test-first (the `domain-rule` skill); the year goes through `api-change`.
      Decide in the spec: what the oldest activity is (recommended: the earliest finished session or stored activity,
      one list for every chart, so a year can be empty on one of them and the card says so); how the select and the
      period's switch work together (recommended: the select beside the switch, with "Year" as its empty choice; picking
      one clears the other); the order of the years (recommended: oldest first); what "Bike distance by year" does, as it
      already has a bar for every year (recommended: with a year picked, its rides by month, and a choice that goes back
      to all years); the step of a picked year on the distance charts (recommended: months); where the volume chart's
      change in % starts (recommended: at each line's first point in the year, as in a period); whether the axis runs
      the whole year or ends today for the current one (recommended: ends at the current month); whether the choice is
      kept after leaving the page (recommended: no, like the periods); and whether the chart of task 91 gets the select
      too (recommended: yes, in whichever of the two tasks is built last).
      Watch for: `period`, required by the endpoints today, which older clients keep sending; a year that isn't one or
      is out of range (400); a year's edges by the local start date, 1 January exactly, not the Monday of its week as
      for the periods; 0 km in the months before the first distance ever; `ChartCard`, shared with the Measures page,
      whose charts don't get the select; the marked date, forgotten when the year changes; the titles in the box, which
      need the year; the card's header on a phone, with a title, a switch and a select; and the demo, whose data covers
      one or two years.
      Scope: Progress (Volume chart, Distance charts: the periods, and "what is older than a year is on no chart",
      updated by this task); Accounts (demo).
      Design: not in the mockups; built from the existing charts and the select of `@rrzadca/radinf-ui`
      (`docs/design/README.md`).
      Spec: `specs/092-progress-chart-years/`.
      Done when: shared domain cases cover a picked year (its first and last day, a year without data, the current year,
      the change in % from the year's first point); API tests cover the list of years (sessions only, activities only,
      neither), a wrong year, an older client's request without one, and that a user never sees another's data;
      component tests cover the select, going back to a period and an empty year; and the end-to-end tests pass, in both
      themes and languages, on an iPad-sized and a phone-sized viewport.
