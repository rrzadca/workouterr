# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 70). Later milestones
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

Tasks 1–68 (Milestones 0 to 3, Removing registration, Start page and Strava activities) are in
`docs/history/completed-tasks.md`. When every task of a milestone is ticked, move the milestone there.

New tasks go below, under the milestone they build.

## Strava activities

- [ ] **69. Clearer icons and activity days in the week card.** A Workouterr session's icon becomes `dumbbell`, the one
      the history shows for weight training, in place of `biceps-flexed` (task 67). A day with only other activities is
      marked too, not just listed: today only a finished gym session marks it (the tick). A run gets its own icon, a
      sport shoe (Lucide's `sport-shoe`), wherever sports have icons, the history included; a walk keeps `footprints`.
      Web only: the API's answers don't change.
      This replaces two decisions in the scope: the session's icon is never a sport's (task 67), and the day's tick
      marks gym sessions only (task 64).
      Decide first, and record in the scope: how an activity's day is marked (the same tick, or a mark of its own so gym
      days still stand out), what a day with both shows and what a screen reader hears for each; whether trail and
      virtual runs get the shoe too; whether session rows in the history, which have no icon today, get the dumbbell;
      whether `biceps-flexed` is removed, as nothing else uses it.
      Scope: Session tracking (the week card); Strava → Activities in the week, Activities in the history.
      Design: not in the mockups; built from the week card's existing day marks and entries.
      Spec: `specs/069-week-card-icons/`.
      Done when: unit tests cover the session's icon, different icons for a run and a walk, and the mark of a day with a
      session, with only an activity, with both and with neither, and on an iPad-sized and a phone-sized viewport a past
      week shows them in both themes.
