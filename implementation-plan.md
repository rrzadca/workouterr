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

Tasks 1–79 and 81–109 (Milestones 0 to 3, Removing registration, Start page, Strava activities, Body measures, Measures
page, Progress charts, Chart improvements, FTP, Chart details on hover, Security headers, Measures chart periods, FTP
with weight, FTP chart in W/kg, Smoothed chart lines, Strava recording app, Yearly ride distances, Latest card: FTP, weight and
BMI, Footer, Top bar, Fitness, fatigue and form, Year on the Progress charts, Trends on the charts, Chart
defaults, All on the measures chart, All on the fitness chart, Top bar and footer always on screen, Lower buttons,
Year summary, Steps of activities on foot, Gym trainings stored once, Fitness chart without fatigue, Volume chart in kilograms,
Measures chart without its button, BMI ranges in a dialog, Total on the bike distances chart, Weight and
measures on separate charts, Total in the middle of the bike distances chart, and Colours of the measures and bike
distances charts) are in `docs/history/completed-tasks.md`;
task 80 was removed. When every task of a milestone is ticked, move the milestone there.

New tasks go below, under the milestone they build.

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
