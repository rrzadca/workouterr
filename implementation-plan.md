# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 79). Later milestones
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

Tasks 1–77 (Milestones 0 to 3, Removing registration, Start page, Strava activities, Body measures, Measures page,
Progress charts and Chart improvements) are in `docs/history/completed-tasks.md`. When every task of a
milestone is ticked, move the milestone there.

New tasks go below, under the milestone they build.

## FTP

- [ ] **78. FTP on the Measures page.** FTP (functional threshold power) is the power in watts a rider can hold for
      about an hour. The owner does an FTP test from time to time (2026-12-23) and wants to save each result and see
      the progress on a chart.
      A third kind of entry beside the weight and the measures: a date and the FTP in whole watts, added and deleted
      like them. A new table (one migration), new optional fields in the body overview and new endpoints through the
      `api-change` skill, chart points test-first through the `domain-rule` skill. The export and the demo data get it
      too.
      Decide first, and record in the scope: where the progress shows (recommended: a chart of its own on the Measures
      page, in watts, as the chart there shows changes in % and a rising FTP is a different story from a waist);
      its periods (tests are rare, so 3 months often holds one point or none; recommended: 1 year at first, and whether
      this chart alone gets "All" back, which task 76 took off every chart); what is entered (recommended: the final
      FTP, not the test's average power with the app taking 95% or 75% of it); the limits (recommended: 50–600 W); and
      where the latest value stands (recommended: a sixth tile on the Latest card, with its date).
      Decide too: whether W/kg shows beside the watts, from the average weight of the test's week (recommended: not
      now); and whether the privacy policy and the consent text, which name body measures, must name FTP.
      Scope: Body measures; Progress (the periods); Accounts (consent, export, demo accounts).
      Design: not in the mockups; built from the Latest card and the shared chart card (`docs/design/README.md`).
      Spec: `specs/078-ftp/`.
      Done when: domain tests cover the chart's points (none, one, two on one date, the period's edges); API tests cover
      adding, the limits, a future date, deleting, the export, and that a user never sees another's; component tests
      cover the tile, the form, the list and the chart with several tests, one and none; and an end-to-end test adds an
      FTP result, sees it on the tile and the chart, and deletes it, in both themes and languages, on an iPad-sized and
      a phone-sized viewport.
