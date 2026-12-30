# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 119). Later milestones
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
watch/                        Garmin watch app (Connect IQ), self-contained, built by hand
  CLAUDE.md                   watch conventions and commands
  source/, test/              the app and its unit tests
  resources/, resources-pol/  English and Polish texts, icon
  scripts/                    build.sh, test.sh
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

Tasks 1–79 and 81–114 (Milestones 0 to 3, Removing registration, Start page, Strava activities, Body measures, Measures
page, Progress charts, Chart improvements, FTP, Chart details on hover, Security headers, Measures chart periods, FTP
with weight, FTP chart in W/kg, Smoothed chart lines, Strava recording app, Yearly ride distances, Latest card: FTP, weight and
BMI, Footer, Top bar, Fitness, fatigue and form, Year on the Progress charts, Trends on the charts, Chart
defaults, All on the measures chart, All on the fitness chart, Top bar and footer always on screen, Lower buttons,
Year summary, Steps of activities on foot, Gym trainings stored once, Fitness chart without fatigue, Volume chart in kilograms,
Measures chart without its button, BMI ranges in a dialog, Total on the bike distances chart, Weight and
measures on separate charts, Total in the middle of the bike distances chart, Colours of the measures and bike
distances charts, Earlier years on the start page, Weights from Garmin, Progression, and Routine changes from a session) are in
`docs/history/completed-tasks.md`; task 80 was removed. When every task of a milestone is ticked, move the milestone there.

New tasks go below, under the milestone they build.

## Garmin watch

A simple watch app for the owner's epix 2 (Connect IQ, Monkey C): start the upcoming session, mark sets done, see the
rest timer, save the session. Decided with the owner on 2026-12-28: a set is logged at its target values, and missed
reps are corrected later on the iPad.

- [x] **115. Watch login and endpoints.** The API lets a watch start the active plan's upcoming session, log a set and
      finish, with a token of its own instead of the browser's cookie.
      Before the spec, a throwaway watch app proves on the owner's epix 2 that it can send a request with an
      `Authorization` header to the production server through the phone, and read the JSON answer. If it can't, stop and
      rethink both tasks.
      Decide in the spec: how the watch gets its token (decided: a command on the server),
      how long it lasts and where it is revoked; whether the watch has small endpoints of its own (recommended) or uses
      `PUT /api/sessions/{id}`; what the upcoming session is without an active plan (recommended: a message, no choice of
      routine); what happens when a session is already in progress (recommended: the watch continues it); how the mark for
      next session is set, as pre-select runs in the browser today (recommended: the API applies the C# rule); and whether
      any user can connect a watch or only the owner.
      Watch for: the token opening the watch endpoints only, stored hashed and never logged; the CSRF guard staying as
      strict for the cookie; a repeated request never logging a set twice or making a second session; a session the iPad
      changed meanwhile; and answers small enough for the watch's memory.
      Scope: Session tracking; Garmin; Non-functional requirements (Online only, one device at a time; API-first).
      Updated by this task.
      Design: none. The token is set by a command on the server, so Settings has no card for it.
      Spec: `specs/115-watch-api/`.
      Done when: API tests start, log and finish a session with a token, and cover each request sent twice, a wrong and a
      revoked token, the token refused outside the watch endpoints, another user's session, no active plan and a session
      already in progress; the next session's target follows from one done on the watch; and the contract and the client
      are up to date.

- [x] **116. Watch app.** A Connect IQ app in a new `watch/` folder, copied to the watch over USB (no store listing). It
      shows the upcoming routine and starts it; shows the exercise, the set's number and its target; logs the set with
      START; counts the rest down and vibrates at zero; and saves the session after the last set, or earlier when asked.
      Depends on task 115.
      Decide in the spec: whether it also records a Garmin strength activity with heart rate (recommended: yes); how a set
      logged by mistake is undone, and how an exercise is skipped, if at all; what leaving the app in the middle does
      (recommended: reopening it continues the session); the languages (English, Polish or both); and how it is tested and
      built (recommended: unit tests in the Connect IQ simulator, run by hand, outside CI).
      Watch for: a lost phone connection (sets not sent yet are kept on the watch, sent again in order, and not lost when
      the app closes), which is an exception to "online only"; the session finishing only once every set has arrived; the
      timer staying correct after the screen dims; Garmin Connect perhaps having to be open on an iPhone; the developer
      signing key and the token staying out of the repository; and the recorded activity not showing twice in the week.
      Scope: Session tracking (Rest timer; finishing); Garmin (Strength training); Non-functional requirements (Online
      only). Updated by this task, with the repository layout above and a `watch/CLAUDE.md` with its commands.
      Design: not in the mockups; settled in the spec.
      Spec: `specs/116-watch-app/`.
      Done when: unit tests cover the order of the sets, the rest timer and the unsent sets; and the owner has done a whole
      session on the epix 2, with the phone out of reach for some of its sets, and seen every set in the history once.

- [x] **119. The watch app's own recordings are never imported.** The strength activity the watch app saves to Garmin Connect
      stays there, and is never stored in Workouterr, where the session already is. Asked for by the owner on 2026-12-30.
      Done before task 117. Number 118 is skipped: an old branch has it.
      Today one shows until its session is finished and synced, and for good when the session is discarded or deleted.
      Decided with the owner: a strength training named `Workouterr` is left out whatever the sessions are, by the rule Garmin's
      sync shares with the Strava archive import.
      Depends on task 116.
      Watch for: other strength trainings keeping today's rule; and recordings already stored going with the next sync.
      Scope: Garmin (Strength training); Garmin watch (Recording); Strava (Archive import). Updated by this task.
      Design: none.
      Spec: `specs/119-watch-recordings-left-out/`.
      Done when: tests cover a recording with no session, with one in progress, and one already stored; and after the deploy
      production has no Garmin activity named `Workouterr`.

- [ ] **117. One session on the watch and the iPad.** A session started on either device goes on with on the other, with no
      reload: each shows the sets logged, the values changed, the finish and the discard made on the other one. Asked for by
      the owner on 2026-12-30, after a session on the watch: the iPad, open since before, still offered to start a new one.
      Both already share the session on the server, but the iPad asks for it once per page load (`LiveSession.load`), and
      the watch only when it sends something, is opened, or shows an exercise without a target.
      Decided with the owner: the rest timer is shared too. A set logged on either device starts the rest on both, worked out
      from the time it was logged.
      Depends on task 116.
      Decide in the spec: how the iPad learns of changes (recommended: asking every few seconds while the page is visible, and at
      once when it is shown again; no open connection to the server) and how often the watch asks (recommended: every 15–30
      seconds during a session, weighed against its battery); what the iPad says when a session appears, ends or is discarded
      elsewhere, and what happens to an open dialog; whether skip, +15 s and −15 s stay on the device they were pressed on
      (recommended: yes, as the server doesn't know of them); and whether both devices signal the end of a rest (recommended:
      yes, the iPad's sound has its setting).
      Watch for: a change on the iPad not saved yet never being overwritten by an answer, nor an older answer replacing a newer
      session; the set or card being edited not moving under the finger; marks and notes chosen on the iPad staying; clocks that
      differ between the devices; a rest already over not signalling late; and requests stopping while the page is hidden or
      nobody is logged in.
      Scope: Session tracking (Rest timer; Forgotten session); Garmin watch; Non-functional requirements (Online only, one device
      at a time, which this task replaces for the watch and the iPad).
      Design: `docs/design/screens/StartScreen.jsx`, `docs/design/screens/SessionScreen.jsx`; nothing new is drawn there.
      Spec: `specs/117-shared-session/`.
      Done when: tests on both sides cover a session started, logged in, finished and discarded on the other device, an unsaved
      change kept, and the shared rest; the iPad checklist has a run; and the owner has done a session switching between the
      epix 2 and the iPad, with no reload and every set in the history once.
