# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 65). Later milestones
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

Tasks 1–62 (Milestones 0 to 3, Removing registration and Start page) are in `docs/history/completed-tasks.md`. When
every task of a milestone is ticked, move the milestone there.

New tasks go below, under the milestone they build.

## Strava activities

All of the owner's Strava activities, past ones included, in Workouterr: shown in the week card now, analysed in
later tasks. They come from the archive Strava sends on request (Settings → My account → Download or delete your
account), whose `activities.csv` lists every activity; the API reads only what the athlete's token can see now.

- [x] **63. Import the Strava archive.** In the Strava card in Settings, shown only while a Strava account is
      connected, the user picks the archive's `activities.csv` and the API imports its activities for that user;
      the card then shows how many were imported or updated, and when the last import ran.
      Decide first, and record in the scope: that imported activities are stored in PostgreSQL (the scope says nothing
      from Strava is stored; the archive is the user's own file, not read through Strava's API), what goes with them
      (disconnecting, connecting another Strava account, deleting the account, the data export, the privacy policy,
      whose change asks every user for consent again: task 61); which columns are kept (the week needs name, sport,
      distance, moving time and the local start date; analysis may want more, such as elevation, heart rate, calories
      and the sport's raw value); whether the user picks the CSV or the whole ZIP (the ZIP carries every GPS file and
      is large) and the upload's size limit; how the CSV is read: its headers, dates, sport names and numbers follow
      the Strava account's language (a Polish archive has `Data aktywności` "19 gru 2026, 09:02:03", `Rodzaj
      aktywności` "Jazda", `Dystans` "34,71" in km and a second `Dystans` in metres, two `Czas całkowity`), which
      languages are read, and in which time zone the dates are (the column carries none) and how the local start date
      follows; what a second import of a newer archive does (the activity ID makes it update, not duplicate);
      Workouterr's own uploads in the archive (left out like in the live list: by the activity IDs uploads recorded,
      since the CSV has no external ID); what a bad file or bad rows give the user; how imported and live-read
      activities (Strava → Activities in the week, not built yet) share the week without showing one twice.
      Scope: Strava (Connection, Activities in the week); Accounts (data export, deleting the account);
      Non-functional requirements → Privacy.
      Design: not in the mockups (`docs/design/README.md`); built from the Strava card's existing components.
      Spec: `specs/063-strava-archive-import/`.
      Done when: API tests import a Polish and an English sample of `activities.csv` (a re-import updates, own uploads
      are left out, a bad file is refused), and on an iPad-sized viewport the owner imports the real archive from the
      Strava card and sees the count.
- [x] **64. Strava activities in the week.** The start page's week card lists the shown week's Strava activities
      (imported in task 63) under their days beside the gym sessions: name, sport with an icon, distance in km (none
      without one) and moving time; the day's tick still marks gym sessions only.
      The week reads stored activities only (task 63: nothing is read from Strava's API), by the indexed local start
      date of the `activities` table.
      Decide first, and record in the scope: how the week's request carries them (the range task 62 chose, an
      optional field through the `api-change` skill); the icon per sport and the sports without one.
      Scope: Strava → Activities in the week; Session tracking (the week card).
      Design: not in the mockups; built from the week card's session entry.
      Spec: `specs/064-strava-activities-in-week/`.
      Done when: unit tests cover a week with activities and one without, and on an iPad-sized viewport a past week
      shows the activities from the imported archive under their days.
- [ ] **65. Garmin activities.** New activities from the owner's Garmin devices (Epix 2, Edge 530) through Garmin's
      official Personal API (pull, with the owner's own token; first check
      https://connect.garmin.com/app/settings/personalApiToken), stored in the `activities` table with source
      `GARMIN`.
      Decide first, and record in the scope: the fields and history the API gives, how often it is pulled, where the
      token is kept, which copy wins when an activity is both in the archive and in Garmin, and the privacy text.
      Scope: Strava (Activities in the week, Archive import); Non-functional requirements → Privacy.
      Spec: `specs/065-garmin-activities/`.
      Done when: set by its spec (the spec named only the decisions; the owner sets the check).
