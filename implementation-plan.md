# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 108). Later milestones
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

Tasks 1–79 and 81–105 (Milestones 0 to 3, Removing registration, Start page, Strava activities, Body measures, Measures
page, Progress charts, Chart improvements, FTP, Chart details on hover, Security headers, Measures chart periods, FTP
with weight, FTP chart in W/kg, Smoothed chart lines, Strava recording app, Yearly ride distances, Latest card: FTP, weight and
BMI, Footer, Top bar, Fitness, fatigue and form, Year on the Progress charts, Trends on the charts, Chart
defaults, All on the measures chart, All on the fitness chart, Top bar and footer always on screen, Lower buttons,
Year summary, Steps of activities on foot, Gym trainings stored once, Fitness chart without fatigue, Volume chart in kilograms,
Measures chart without its button, and BMI ranges in a dialog) are in `docs/history/completed-tasks.md`;
task 80 was removed. When every task of a milestone is ticked, move the milestone there.

New tasks go below, under the milestone they build.

## Total on the bike distances chart

- [ ] **106. Total distance on "Bike distances".** At the top of the "Bike distances" card on the Progress page stands the
      distance of all rides together in the period or year shown ("1,234.5 km"), the same six kinds as the "All rides"
      bars. It follows the switch of periods and the select of a year.
      The total is new: added up in `DistanceChartRules` from exact metres and rounded once, as every distance is, cases
      first (`domain-rule` skill), and sent as an optional field (`api-change` skill). The browser doesn't add up the
      bars, whose rounding would show.
      Decide in the spec: which days count (recommended: the weeks or months of the bars, the first one whole, so the
      total and the bars never disagree, though 1 year can then hold a few weeks more than a year); where it stands
      and how it looks (recommended: under the title, above the drawing, a large number with a short label, "All
      rides"); whether thousands are separated (recommended: yes, as on the "This year" card); what a year without a ride
      says (recommended: no total, as the card already says "Nothing in 2024."); and whether "Walking and running
      distances" gets one too (recommended: no, as it has no total of its sports).
      Watch for: the old total, which must stay with the old bars while another period loads (`lastAnswerOf`); the shared
      `ChartCard`, which has no place for it yet and must look the same on the other charts; the header on a phone, where
      the switch and the select already move under the title; screen readers, which need the total with its label; and a
      picked year, whose total must equal its bar on "Bike distance by year" and, for the current one, the rides on the
      "This year" card.
      Scope: Progress (Distance charts). Updated by this task.
      Design: not in the mockups; built from the existing chart (`docs/design/README.md`).
      Spec: `specs/106-bike-distance-total/`.
      Done when: the domain cases cover weeks, months and a picked year, a first month taken whole, a total that differs
      from the sum of the rounded bars, a distance under 0.1 km and no ride in the days shown; an API test covers the new
      field, null on foot; component tests cover the total in both languages, its change with the period and the year, the
      chart on foot without it, a year without a ride and an answer without the new field; and the end-to-end tests pass,
      in both themes and languages, on an iPad-sized and a phone-sized viewport.

## Weight and measures on separate charts

- [ ] **107. Weight and measures apart.** "Changes over time" on the Measures page becomes two charts, each a card of its
      own: one with the weight's line alone, one with the four measures (chest, arm, waist, leg). Only the weight's has a
      trend. The points stay as they are: the week's average for the weight, each date taken for a measure.
      The web app alone changes: `GET /api/body/chart` already sends every line with its values and changes, and
      the weight's trend with both.
      Decide in the spec: whether the weight is drawn in kg (recommended: yes, as it was in % only to share an axis with
      centimetres; the box can keep the change in %) and the measures stay in % (recommended: yes, as an arm and a chest
      are too far apart in cm for one axis to show their changes); the least the kg axis covers, so a change of 0.2 kg
      isn't a cliff; the titles, in both languages (recommended: "Weight over time" and "Measures over time"); their
      place (recommended: the weight, the measures, then the FTP, each over the whole width); whether each has its own
      period (recommended: yes, as every other chart, both opening on 3 months); and what a card says without any entry
      of its kind (recommended: each its own sentence, the card staying there).
      Watch for: the one request both cards now read, which with two periods becomes two, both made again after every
      add or delete; `lastChart`, the old lines kept while another period loads, now for each card; one card failing
      and trying again without the other; `hasEntries`, true with a weight alone, which each card now needs for its
      own kind; the trend's height, `changePercent` today and the value on an axis in kg; the legend of a single line;
      and task 104, which takes the button "Last added measures" away (if it isn't built first, the button goes to the
      measures' card).
      Scope: Body measures (One card, Changes over time, FTP chart), Progress (Trend). Updated by this task.
      Design: not in the mockups; built from the existing charts (`docs/design/README.md`).
      Spec: `specs/107-separate-weight-chart/`.
      Done when: component tests cover each chart's lines, legend and box, the trend on the weight's alone and its
      sentence in kg, each period changed without the other, one card failing alone, only weights, only measures and no
      entries; the contract is unchanged; and the end-to-end tests pass, in both themes and languages, on an iPad-sized
      and a phone-sized viewport.
