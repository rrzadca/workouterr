# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 111). Later milestones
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

Tasks 1–79 and 81–108 (Milestones 0 to 3, Removing registration, Start page, Strava activities, Body measures, Measures
page, Progress charts, Chart improvements, FTP, Chart details on hover, Security headers, Measures chart periods, FTP
with weight, FTP chart in W/kg, Smoothed chart lines, Strava recording app, Yearly ride distances, Latest card: FTP, weight and
BMI, Footer, Top bar, Fitness, fatigue and form, Year on the Progress charts, Trends on the charts, Chart
defaults, All on the measures chart, All on the fitness chart, Top bar and footer always on screen, Lower buttons,
Year summary, Steps of activities on foot, Gym trainings stored once, Fitness chart without fatigue, Volume chart in kilograms,
Measures chart without its button, BMI ranges in a dialog, Total on the bike distances chart, Weight and
measures on separate charts, and Total in the middle of the bike distances chart) are in `docs/history/completed-tasks.md`;
task 80 was removed. When every task of a milestone is ticked, move the milestone there.

New tasks go below, under the milestone they build.

## Colours of the measures and bike distances charts

- [ ] **109. Orange waist, and new colours for the rides.** On the measures chart the waist's line turns orange (green
      today). On "Bike distances" the ride turns blue (rose today), the gravel ride orange (indigo today) and the
      mountain bike ride red (light blue today). Each colour changes wherever the line's look is shown: the line, its
      markers, its trend, the legend and the box. Every other line keeps its colour, on these charts and the others.
      The web app alone changes: the chart tokens (`tokens.css`), the looks (`line-looks.ts`) and the two lists that pick
      them (`chart-lines.ts`, `distance-lines.ts`).
      Decide in the spec: how a line gets a colour other than its marker's, as each token is named after its marker and
      shared by every chart, so changing a token's value would recolour the others too (recommended: new tokens named
      after their colours, `--chart-orange`, `--chart-red` and `--chart-blue`, used by these lines only, which keep their
      markers); whether the blue is new or the triangle's (recommended: new, as the triangle's is close to teal in the
      dark theme); and the exact values in both themes.
      Watch for: orange beside red, and both beside the greens of the e-mountain bike and virtual rides and of the leg, for
      colour-blind users: each pair on a chart is checked in both themes, as the present ones were; the blue beside the
      e-bike ride's purple; the contrast of the orange on the light card; and the red, which must not read as an error.
      Scope: Body measures (The measures, whose colours are written there as "blues and greens"); Progress (Distance
      charts). Updated by this task.
      Design: not in the mockups; built from the existing charts (`docs/design/README.md`).
      Spec: `specs/109-chart-line-colours/`.
      Done when: the four lines have their new colours in the drawing, the legend and the box, in both themes, with their
      markers unchanged; every pair of colours on the two charts passes the check for normal vision and the two common
      red-green colour blindnesses; component tests cover which look each line has; the other charts are unchanged; and
      the end-to-end tests pass, in both themes and languages, on an iPad-sized and a phone-sized viewport.

## Earlier years on the start page

- [ ] **110. Previous and next year on the "This year" card.** The start page's year card moves between years the way the
      week card moves between weeks: previous and next buttons beside the title, buttons only. The title is "This year" for
      the current year and the year itself ("2025") for another, from which a "This year" button returns. Next is disabled
      on the current year and previous has no limit. The start page always opens on the current year. An earlier year shows
      the same four parts, counted by the same rules, with 0 for what it lacks.
      Decide in the spec: how the card asks for an earlier year, as `GET /api/progress/year-summary` takes only `today` and
      sums up its year (recommended: an optional `year` beside it, through the `api-change` skill, so `today` keeps its
      meaning; sending the year's December 31 as `today` would work with no API change); which years the API accepts
      (recommended: none after the current one, a 400 that names the field); and what stands in the card while another year
      loads (recommended: its title at once and the spinner at the numbers' height, so the page doesn't jump).
      Watch for: a year's numbers never standing under another year's title, also when the buttons are tapped quickly; the
      date changing with the page open, where a card on the current year follows it to the new one and a card on an earlier
      year stays there; a year that can't be loaded, where "Try again" asks for that year and the buttons still work; the
      title announced to screen readers when it changes, and the buttons named for the year, apart from the week's; and
      the week card, which moves on its own.
      Scope: Session tracking (the "This year" card, and the week card's previous / next buttons as the model). Updated by
      this task.
      Design: not in the mockups; built from the week card's header (`docs/design/README.md`).
      Spec: `specs/110-year-navigation/`.
      Done when: the card moves to earlier years and back, with the right numbers for each; API tests cover an earlier year,
      a year without anything, a refused year and a request without a year; component tests cover the title, the disabled
      next, the return, a failed year and the change of date; and the end-to-end tests pass, in both themes and languages,
      on an iPad-sized and a phone-sized viewport.
