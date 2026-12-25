# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 94). Later milestones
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

Tasks 1–79 and 81–92 (Milestones 0 to 3, Removing registration, Start page, Strava activities, Body measures, Measures
page, Progress charts, Chart improvements, FTP, Chart details on hover, Security headers, Measures chart periods, FTP
with weight, FTP chart in W/kg, Smoothed chart lines, Strava recording app, Yearly ride distances, Latest card: FTP, weight and
BMI, Footer, Top bar, Fitness, fatigue and form, and Year on the Progress charts) are in
`docs/history/completed-tasks.md`; task 80 was removed. When every task of a milestone is ticked, move the milestone there.

New tasks go below, under the milestone they build.

## Trends on the charts

- [ ] **93. Show trends on the FTP, yearly distance and weight charts.** The FTP chart, "Bike distance by year" and the
      weight on "Changes over time" each get a trend: a dashed straight line that shows which way the values go, over
      their ups and downs. The API works it out, test-first (the `domain-rule` skill); it reaches the browser as new
      optional fields through `api-change`.
      Decide in the spec: what the trend is (recommended: the straight line that fits the points shown best, by least
      squares, spaced by real time); how many points it needs (recommended: three, as through two it only repeats the
      line); whether the current year counts on "Bike distance by year" (recommended: no, as it isn't over and would
      pull the trend down; the line ends at the last whole year); whether the four measures get a trend too
      (recommended: no, the weight alone, as ten lines can't be read); whether the trend follows the picked period
      (recommended: yes, worked out from the points shown); whether it runs past the last point as a forecast
      (recommended: no); its look (recommended: the colour of its own line, dashed and thinner, without markers); where
      it is named (recommended: one "Trend" row in the legend); and whether the box and the screen readers' table say
      anything about it (recommended: not in the box; for screen readers one sentence with the change per month or
      year).
      Watch for: the weight's line, in % since its first value, so its trend must be on the same scale and needn't
      start at 0%; the weight's current week, whose point lies ahead of today; the FTP chart in W/kg, without the
      results that have no weight; a trend of yearly km that would go below 0; the axes, which must have room for the
      trend's ends; a straight line over the bars, from the middle of the first bar to the middle of the last one it
      counts; the smoothing, which must not bend it; the marked date and the box, for which the trend's ends are no
      points; `ChartCard` and `LinesChart`, shared with the charts without a trend; the dashed stroke of "form" on the
      fitness chart, which means something else there; an older API's answer without the fields; and the demo, which
      has rides in one or two years, so no yearly trend.
      Scope: Body measures (Changes over time, FTP chart); Progress (Distance charts: "Bike distance by year").
      Design: not in the mockups; built from the existing charts (`docs/design/README.md`).
      Spec: `specs/093-chart-trends/`.
      Done when: shared domain cases cover the trend against hand-computed numbers (rising, falling, flat, points at
      uneven distances in time, too few points, the current year left out); API tests cover the three answers with and
      without a trend, and that a user never sees another's data; component tests cover the dashed line, the legend, and
      a chart without a trend; and the end-to-end tests pass, in both themes and languages, on an iPad-sized and a
      phone-sized viewport.
