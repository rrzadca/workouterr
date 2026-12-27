# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 113). Later milestones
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

Tasks 1–79 and 81–110 (Milestones 0 to 3, Removing registration, Start page, Strava activities, Body measures, Measures
page, Progress charts, Chart improvements, FTP, Chart details on hover, Security headers, Measures chart periods, FTP
with weight, FTP chart in W/kg, Smoothed chart lines, Strava recording app, Yearly ride distances, Latest card: FTP, weight and
BMI, Footer, Top bar, Fitness, fatigue and form, Year on the Progress charts, Trends on the charts, Chart
defaults, All on the measures chart, All on the fitness chart, Top bar and footer always on screen, Lower buttons,
Year summary, Steps of activities on foot, Gym trainings stored once, Fitness chart without fatigue, Volume chart in kilograms,
Measures chart without its button, BMI ranges in a dialog, Total on the bike distances chart, Weight and
measures on separate charts, Total in the middle of the bike distances chart, Colours of the measures and bike
distances charts, and Earlier years on the start page) are in `docs/history/completed-tasks.md`;
task 80 was removed. When every task of a milestone is ticked, move the milestone there.

New tasks go below, under the milestone they build.

## Weights from Garmin

- [ ] **111. One-time import of the weights from Garmin Connect.** A CLI command, run once by the owner on the server,
      stores the weight history of the connected account as ordinary weights: one per date, Garmin's. A date that already
      has weights in the app gets Garmin's instead; a date that Garmin doesn't have keeps its own. The weights then count
      everywhere a typed one does: the week's average, the BMI, the weight chart, the W/kg of that date's FTP and the
      export. No sync, no button and nothing new on screen: later weights are still typed in.
      It uses the key stored by `garmin connect` and `GET /weight-service/weight/range/{start}/{end}?includeAll=true` of the
      Personal API, which Garmin's official Python client lists. Its answer is described nowhere we found.
      Decide in the spec: the answer's fields, unit, dates and longest range, from a read-only check with the owner's key
      before anything else; the command (recommended: `garmin import-weights <email>`, which only counts what it would add
      and replace unless `--apply` is given); which weighing stands for a date with several (recommended: the last of the
      day, as in the app the one added later wins); how far back it reads (recommended: everything Garmin has); how many
      decimals are kept (recommended: 2, halves away from zero); what happens to a weight outside 20–400 kg (recommended:
      left out and counted); and which `AddedAt` the rows get, as the weight list shows the last five added (recommended:
      Garmin's time of the weighing, so old weights don't fill the list).
      Watch for: the replaced weights being gone for good, so a database backup comes first; every weight of a replaced
      date going, not only the last; the FTP results of a replaced date staying, with their W/kg worked out from the new
      weight; all or nothing, in one transaction, when Garmin fails halfway or an answer can't be read; a second run
      changing nothing; the date being the local one of the weighing, not UTC's; exact decimals from Garmin's number to
      `numeric`; weights that Garmin fills in without a weighing (from the profile), if it does; and no email, key or
      weight in the output or the logs, only counts.
      Scope: Body measures; Garmin (which says "no history", true of the activities only). Updated by this task, with
      `docs/server-setup.md` (Garmin) and the commands in `api/CLAUDE.md`.
      Design: none, no UI.
      Spec: `specs/111-garmin-weight-import/`.
      Done when: API tests with `FakeGarmin` cover an added date, a replaced one (with one and with two weights, and with an
      FTP result), a date only the app has, several weighings on one day, a refused weight, a failure halfway, a second
      run, a run without `--apply`, and an account that is unknown or not connected; another user's weights are untouched;
      and the owner has run it on the server after a backup and seen the weights on the Measures page.

- [ ] **112. Import the weights with a button.** The Garmin card in Settings gets an "Import weights" button, which replaces the
      existing weights with Garmin's after a confirmation. It takes the place of task 111's command, which the owner never ran on
      the server, and reuses its import.
      Decide in the spec: whether weights on dates that Garmin doesn't have go too (recommended: yes, all of them); what the
      dialog says (recommended: a fixed warning, without counts); whether the command stays (recommended: removed); and how task
      111 is closed (recommended: ticked, with its check on production moved here).
      Watch for: deleted weights being gone for good; an answer without weights never emptying the app; all or nothing when
      Garmin fails; FTP results staying; a second tap while an import runs; and no email, key, date or weight in the logs.
      Scope: Garmin; Body measures. Updated by this task, with `docs/server-setup.md` (Garmin) and the commands in
      `api/CLAUDE.md`.
      Design: not in the mockups; built from the Strava card's archive section and its dialog.
      Spec: `specs/112-garmin-weights-button/`.
      Done when: API tests cover the replacement, an answer without weights, every failure, an unconnected account and another
      user's weights; component tests cover the dialog, the busy button, the result and every failure; and the owner has imported
      the weights on production and seen them on the Measures page.
