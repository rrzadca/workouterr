# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 78). Later milestones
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

Tasks 1–75 (Milestones 0 to 3, Removing registration, Start page, Strava activities, Body measures, Measures page and
Progress charts) are in `docs/history/completed-tasks.md`. When every task of a milestone is ticked, move the milestone
there.

New tasks go below, under the milestone they build.

## Chart improvements

From the owner's first look at the charts of tasks 71 to 75 (2026-12-23).

- [ ] **76. Chart and measures improvements.** On the volume chart, the tapped box shows weight × sets in place of the
      volume. The bike chart gets bars with the total distance of all rides. The "Personal records" card leaves the
      Progress page. On the Measures page, the weight's tile looks like the measures' tiles. Every chart loses the period
      "All".
      Scope: Progress; Body measures (the Latest card).
      Design: not in the mockups; built from the existing chart and tiles (`docs/design/README.md`).
      Spec: `specs/076-chart-improvements/`.
      Done when: domain and API tests cover the sets behind a point and the totals of all rides; component tests cover
      both boxes, the bars and the five tiles; the records card is gone; and the end-to-end tests of both pages pass, in
      both themes and languages, on an iPad-sized and a phone-sized viewport.

- [ ] **77. Gravel, road and MTB rides on their own lines.** The bike chart has lines for gravel and MTB rides, but the
      owner sees only ride, virtual ride and e-bike ride: every other ride in the imported Strava archive is a plain
      "Jazda", which imports as `Ride`. Those three are also the only ride types of Strava's older, coarser list, so the
      archive probably never says gravel or MTB (not confirmed by Strava's documentation).
      The owner (2026-12-23) recorded every ride on a Garmin Edge, with a profile per bike set to its type: gravel, MTB,
      e-MTB, and the road bike as a plain ride, as far as they remember. So Garmin's types are the likely source.
      Check first: what Strava itself shows for a few known gravel and MTB rides, what the archive's rows hold for them,
      and which type Garmin Connect has for the same rides (its list goes back to April 2024).
      Decide first, and record in the scope: where a past ride's type comes from (recommended: Garmin's, matched by
      start time; what is older than Garmin's list needs another source, or stays a ride. Otherwise the
      bike named in the archive, which today is never stored; or set by hand in the app), and whether a new import may
      overwrite it. Decide too: whether road rides get a line of their own. Strava has no such type, and Garmin's
      `road_biking` becomes a `Ride` here, so today "Ride" holds the road rides.
      Scope: Progress (Distance charts); Strava → Archive import; Garmin → Sport.
      Spec: `specs/077-ride-types/`.
      Done when: set by its spec.
