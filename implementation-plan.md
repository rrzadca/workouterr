# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 131). Later milestones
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

Tasks 1–79, 81–114 and 120–129 (Milestones 0 to 3, Removing registration, Start page, Strava activities, Body measures, Measures
page, Progress charts, Chart improvements, FTP, Chart details on hover, Security headers, Measures chart periods, FTP
with weight, FTP chart in W/kg, Smoothed chart lines, Strava recording app, Yearly ride distances, Latest card: FTP, weight and
BMI, Footer, Top bar, Fitness, fatigue and form, Year on the Progress charts, Trends on the charts, Chart
defaults, All on the measures chart, All on the fitness chart, Top bar and footer always on screen, Lower buttons,
Year summary, Steps of activities on foot, Gym trainings stored once, Fitness chart without fatigue, Volume chart in kilograms,
Measures chart without its button, BMI ranges in a dialog, Total on the bike distances chart, Weight and
measures on separate charts, Total in the middle of the bike distances chart, Colours of the measures and bike
distances charts, Earlier years on the start page, Weights from Garmin, Progression, Routine changes from a session, History by week,
Next training details, Link to Strava, Activity recordings, and Training volume chart) are in `docs/history/completed-tasks.md`; task 80 was removed, and so were tasks 115–119, the Garmin watch app (2026-12-30:
the owner won't use it). When every task of a milestone is ticked, move the milestone there.

New tasks go below, under the milestone they build.

## Trend and filter on the sessions volume chart

Asked for by the owner on 2027-01-01: see which way the weight lifted goes, for all trainings or only the picked ones.

- [ ] **130. Trend and training filter on the sessions volume chart.** "Sessions volume" gets a trend line, and a select that
      filters its trainings. With none picked, as at first, it shows all of them, as today. The trend is of what is shown, so
      picking a training shows its own. It follows the rules of the other trends (task 93): a dashed straight line through
      at least three points, no forecast, not in the box, and a sentence with both ends for screen readers.
      Decide in the spec: what a "training" is (recommended: a routine, such as A or B, as a plan's line goes up and down between
      routines that lift different weights; the plans are lines already); one or several at once (recommended: one, with "All
      trainings" first); what the select lists (recommended: the routines with a point in the period or year shown, told apart
      by plan when two share a name); what happens to a pick that another period doesn't have (recommended: it stays, and the
      card says there is nothing); the trend with several plans (recommended: one for each plan's line, in its colour); and where
      the filtering is done (recommended: the API, which works out the trend, with an optional parameter).
      Watch for: renamed, archived and deleted routines, as a point now has only the routine's name of that day; two sessions
      on one day, which are one point with both routines: a filter counts only the picked one; the trend's ends staying
      at 0 kg or above on an axis from 0; the shared chart taking one trend today; the select beside the periods and the years on a
      phone; an old API or an open tab without the new fields; and another user's routine as the filter.
      Scope: Progress → Trend, Sessions volume. Updated by this task, as task 129 left the trend out.
      Design: `docs/design/README.md` (Progress page); neither is in the mockups: built from the FTP chart's trend and the
      years' select.
      Spec: `specs/130-sessions-volume-trend-filter/`.
      Done when: domain cases cover the trend of each plan's line, and fewer than three points; API tests cover it with a period and
      a year; component tests cover the select of a training plan (the owner's choice in the spec, not a routine), none picked,
      nothing to show and the trends with their sentences; and an end-to-end test picks a plan, sees only its line, and goes back to
      all.
