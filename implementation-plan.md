# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 87). Later milestones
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

Tasks 1–79, 81–83, 85 and 86 (Milestones 0 to 3, Removing registration, Start page, Strava activities, Body measures,
Measures page, Progress charts, Chart improvements, FTP, Chart details on hover, Security headers, Measures chart periods,
FTP with weight, FTP chart in W/kg and Smoothed chart lines) are in `docs/history/completed-tasks.md`; task 80 was
removed. When every task of a milestone is ticked, move the milestone there.

New tasks go below, under the milestone they build.

## Strava recording app

- [ ] **84. "workouterr.app" on Strava activities.** Strava shows the device or app an activity was recorded with; an
      uploaded session should show workouterr.app there (2026-12-24).
      The upload's file already names its creator, "Workouterr" (`CreatorName` in `StravaActivityBuilder.cs`); it
      becomes "workouterr.app". `creator.name` is the only field for it: the upload's form has none.
      Check first, by hand: what Strava shows today for an uploaded session, on the website and in the mobile app, and
      whether a test upload with the new name shows it. Strava's docs call the field "Device information", but don't
      promise that it is displayed: names are matched to a list of known devices, and shown "in some cases". If it isn't
      shown, the owner asks Strava to recognise the name (the form linked from its uploads docs page); whether to also
      name the app in the description until then is decided in the spec.
      The activity's description also becomes the bare total, "2,580 kg", without "Total weight lifted:" (2026-12-24).
      Watch for: the tests that expect the old name. Activities already uploaded keep it (uploads are one-shot).
      Scope: Strava (What is sent).
      Design: no new UI.
      Spec: `specs/084-strava-recording-app/`.
      Done when: a unit test sees "workouterr.app" as the file's creator, and a real session uploaded to Strava shows
      it as the recording app, or the request to Strava is sent and the scope says what is shown until it is accepted.
