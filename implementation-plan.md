# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 69). Later milestones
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

Tasks 1–65 (Milestones 0 to 3, Removing registration, Start page and Strava activities) are in
`docs/history/completed-tasks.md`. When every task of a milestone is ticked, move the milestone there.

New tasks go below, under the milestone they build.

## Strava activities

- [ ] **66. Strava activities in the history.** The History page lists the stored activities (imported from the Strava
      archive, and from Garmin) among the gym sessions, by month and in start order: name, sport with its icon, distance
      in km (none without one) and moving time, as in the week card. Picking one shows its details in the card beside
      the list, where a session's are: read only, with no Edit or Delete.
      It reads stored activities only (task 63: nothing is read from Strava's API).
      Decide first, and record in the scope: which stored fields the card shows (elapsed time, elevation gain, average
      and max heart rate, calories, commute) and what it does with the missing ones; whether it names the source; how
      the list gets every activity (`GET /api/activities` requires a range today, and an archive holds years of them)
      and where the details come from (the list's answer or an endpoint per activity; the export's `localStartedAt` has
      no offset, which the generated zod schema refuses: `Features/Activities/CLAUDE.md`); whether the list can be
      filtered to sessions or activities, so the sessions stay easy to find; what shows when only one of the two lists
      loads; whether an activity in the week card opens its details here.
      Scope: Session tracking → Session history; Strava → Activities in the week; Garmin.
      Design: `docs/design/screens/HistoryScreen.jsx` for the list and the card; activities are not in the mockups,
      built from the page's existing components and the week card's activity entry.
      Spec: `specs/066-activities-in-history/`.
      Done when: API tests cover the new reads (another user's activity is never returned), unit tests cover a month
      with sessions and activities in order, a user without activities and an activity with missing values, and on an
      iPad-sized viewport picking an imported activity shows its details with no Edit or Delete, while picking a session
      works as before.
- [ ] **67. Simpler entries in the week card.** A Workouterr session gets an icon, like the activities have, and shows
      only its title (the routine's name) and duration: the number of logged sets goes. Every other activity keeps its
      sport's icon and shows only its title and distance: the sport's name and the moving time go. The same under the
      day and in the phone's list under the week. Web only: the API's answers don't change.
      Decide first, and record in the scope (it now lists the sets, the sport and the moving time): the session's icon
      (`dumbbell` is already the icon of weight training activities); what an activity without a distance shows (yoga,
      a gym workout from the watch: the title alone, or its moving time instead); whether the sport's name stays for
      screen readers, since the icon alone then tells the sport.
      The history (task 66) still shows the sport and moving time, so their formatting stays if that task uses it.
      Scope: Session tracking (the week card); Strava → Activities in the week.
      Design: not in the mockups; built from the week card's existing entry.
      Spec: `specs/067-simpler-week-entries/`.
      Done when: unit tests cover a session, an activity with a distance and one without, and on an iPad-sized and a
      phone-sized viewport a week with both shows each with its icon, title and only its duration or distance.
- [ ] **68. Open an entry from the week card.** Tapping a session or an activity in the start page's week opens History
      with that entry picked, its card shown and the list scrolled to it. Both kinds behave the same, under the day and in
      the phone's list. Comes after task 67, which redraws the entries (decided 2026-12-22, task 66).
      Decide first, and record in the scope: how the address names the entry, and what shows when it no longer exists.
      Scope: Session tracking (the week card; Session history); Strava → Activities in the week.
      Design: not in the mockups; built from the week card's existing entry.
      Spec: `specs/068-open-week-entry/`.
      Done when: unit tests cover a session, an activity and an entry that no longer exists, and on an iPad-sized and a
      phone-sized viewport tapping each kind in a past week shows its details in History.
