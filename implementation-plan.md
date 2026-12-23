# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 73). Later milestones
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

Tasks 1–71 (Milestones 0 to 3, Removing registration, Start page, Strava activities and Body measures) are in
`docs/history/completed-tasks.md`. When every task of a milestone is ticked, move the milestone there.

New tasks go below, under the milestone they build.

## Body measures

- [ ] **72. Chart of the weight and the measures.** The Measures page shows how the weight and the measures change over
      time, on one line chart drawn with Apache ECharts (https://echarts.apache.org/). Today it shows only the week's
      average, the last value of each measure and the last five entries, though every entry is stored. The weight and
      the four measures (neck, arm, waist and leg) share the chart and one axis: each line is the change in % since its
      first value in the period shown, so it starts at 0% and small changes stay visible, whatever the unit. Tapping a
      date shows the real values in kg and cm beside the changes. The weight's line looks clearly different: a colour
      family of its own, e.g. red for the weight and blues and greens for the measures, and a thicker line, for a
      colour-blind user. It follows each week's average, as a single weighing swings.
      The API works out the averages and the changes, from exact decimals, and gives the chart its points with their
      real values, as `GET /api/body` answers only the last five entries of each kind: a backward compatible change,
      through the `api-change` skill; the rules for the values are chart values, so test-first through the
      `domain-rule` skill. No schema change.
      ECharts only draws, in a component of our own (no `ngx-echarts`). Import from `echarts/core` only what is used
      (line chart, grid, tooltip, legend, SVG renderer: about 190 kB gzipped, against 393 kB for the whole library,
      measured with 6.1.0); the full build also holds code the production Content-Security-Policy blocks. Load it in a
      `@defer` block with a placeholder of the chart's height, so the initial bundle doesn't grow and the page doesn't
      jump. SVG, not canvas: few points, sharp on the iPad, and the end-to-end tests can read it. One chart instance,
      updated with `setOption`, resized with a `ResizeObserver` and disposed of with the page. The colours are read
      from the semantic tokens and applied again when the theme changes. A time axis spaces the dates by real time, and
      a line joins across an entry without its measure. No zooming, which competes with scrolling the page; no
      animation under reduced motion. The progress page keeps its own bar chart.
      Decide first, and record in the scope: the five colours, in both themes (new semantic tokens, a red that doesn't
      read as an error, and measures that can be told apart); the periods offered (recommended: 3 months, 1 year, all)
      and the one shown at first; how the change is rounded; the date a week's average is drawn at; whether single
      weighings show too, as faint points; where the chart sits on the page, on the iPad and on a phone.
      Decide too: a line with one value in the period, and what the chart shows with no entries; two measures entries
      on one date; what a tap shows for a line with no value on that date; whether the legend hides lines; what a
      screen reader gets instead of the drawing (a translated summary or a table); and whether the demo's four weeks of
      weights and two sets of measures are enough to show the chart.
      Scope: Body measures (replaces "for a history or a chart later (not in V1)"); Accounts (Demo accounts);
      Non-functional requirements → Multilanguage.
      Design: not in the mockups; built from the existing cards and tokens (`docs/design/README.md`).
      Spec: `specs/072-measures-chart/`.
      Done when: domain tests cover the changes against hand-computed ones (the first value at 0%, a rise, a fall,
      rounding, a measure missing from an entry, one value, none); API tests cover the points (their order, the
      period's edges, two entries on one date, none) and that a user never sees another's; component tests cover the
      page with several entries, one and none, and the chart following an added and a deleted entry; the initial bundle
      stays within its budget; and an end-to-end test adds weights and measures, sees the weight's and the measures'
      lines on the chart and the real values after a tap, in both themes and languages, on an iPad-sized and a
      phone-sized viewport.
