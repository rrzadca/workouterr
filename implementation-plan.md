# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 118). Later milestones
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
ios/                          the iPhone and iPad app, self-contained
  CLAUDE.md                   Swift conventions and commands
  Workouterr.xcodeproj        follows the folders below by itself
  Workouterr/                 the app: Features/, Core/ (Api, Session, Preferences, Design), Resources/
  WorkouterrTests/            Swift Testing, on a stubbed network
  scripts/                    tests, translations check
contracts/                    what api, web and ios share
  openapi/workouterr.json     written by api, read by web and by ios's tests, committed
  domain-cases/               JSON test cases run by the C# and TypeScript domain tests
deploy/                       Dockerfiles, compose.yaml, compose.dev.yaml, compose.e2e.yaml, Caddyfile, deploy.sh
.github/workflows/ci.yml      checks on pull requests, deploy after a merge into main (scripts/: which of them a change needs)
specs/                        one folder per task: spec.md (what and why), plan.md (how)
docs/                         design reference (`docs/design/`), server setup, iPad checklist,
                              completed plan tasks (`docs/history/`)
```

## Completed

Tasks 1–79 and 81–112 (Milestones 0 to 3, Removing registration, Start page, Strava activities, Body measures, Measures
page, Progress charts, Chart improvements, FTP, Chart details on hover, Security headers, Measures chart periods, FTP
with weight, FTP chart in W/kg, Smoothed chart lines, Strava recording app, Yearly ride distances, Latest card: FTP, weight and
BMI, Footer, Top bar, Fitness, fatigue and form, Year on the Progress charts, Trends on the charts, Chart
defaults, All on the measures chart, All on the fitness chart, Top bar and footer always on screen, Lower buttons,
Year summary, Steps of activities on foot, Gym trainings stored once, Fitness chart without fatigue, Volume chart in kilograms,
Measures chart without its button, BMI ranges in a dialog, Total on the bike distances chart, Weight and
measures on separate charts, Total in the middle of the bike distances chart, Colours of the measures and bike
distances charts, Earlier years on the start page, and Weights from Garmin) are in `docs/history/completed-tasks.md`;
task 80 was removed. When every task of a milestone is ticked, move the milestone there.

New tasks go below, under the milestone they build.

## Milestone 4 — iPhone and iPad app

A native SwiftUI app in `ios/`, on the same API, for iOS and iPadOS 27 (decided 2026-12-28). It records trainings, weights,
body measures and FTP results; everything else stays on the web. Online only, like the web app, but an unsaved change is kept on the
device and sent again. Installed through TestFlight. It is also the owner's learning path for Swift and SwiftUI.

- [ ] **113. Foundation of the iOS app.** The Xcode project, an API client, login and logout, theme colours, English and Polish,
      tests, CI, and the first build on the owner's devices.
      Decide in the spec: the bundle ID; the language and theme (the device's or the account's); what an account without
      consent sees; the login page's other links; and how a build reaches TestFlight.
      Watch for: exact weights (`Decimal`); a minimum version of its own, apart from the web's; a merge that changes only
      `ios/` not deploying the server, without ever leaving an earlier merge undeployed; required checks that
      never report; and no password or email in the logs.
      Scope: Accounts; Non-functional requirements; Tech stack and hosting → Auth, Tests. Updated by this task.
      Design: `tokens.css`, `screens/LoginScreen.jsx`, `brand/`.
      Spec: `specs/113-ios-foundation/`.
      Done when: the owner logs in on their iPhone and iPad with a TestFlight build, stays logged in after a restart and
      logs out; and CI runs the app's tests.
- [ ] **114. Weight, measures and FTP on iOS.** Add a weight, body measures or an FTP result for a date, see the latest entries
      and delete one. No BMI or charts.
      Decide in the spec: what the screen shows of the web's Measures page; and the app's navigation on each device.
      Watch for: a decimal comma and point both accepted; the date being the device's, never UTC's; the limits being the
      contract's; and an entry not sent twice when a retry follows a lost answer (the POST isn't idempotent);
      the FTP form asking for that day's weight and filling in a known one, by the web's rules; and deleting a weight naming the
      FTP results that go with it.
      Scope: Body measures.
      Design: none; built from the web's Measures page.
      Spec: `specs/114-ios-weight-and-measures/`.
      Done when: a weight, measures and an FTP result added on the iPhone show on the web, and the tests cover every limit.
- [ ] **115. Record a training on iOS.** Start the suggested routine or any other, log and adjust sets with the previous numbers in
      view, rest timer, note and mark, summary, finish or discard, and go on with a session in progress.
      Decide in the spec: the layout on each device; where an unsaved change is kept and when it is sent again; and
      what happens to it after a 409, a 404 or another user's login.
      Watch for: one save at a time, on the version of the last answer; finishing only once the save gets through; the rest
      kept as its end time; the screen staying awake; pre-select in Swift passing `pre-select.json`; and the version
      conflict with an open web tab.
      Scope: Session tracking.
      Design: `screens/SessionScreen.jsx`, `screens/SessionExercise.jsx`, `screens/StartScreen.jsx`.
      Spec: `specs/115-ios-record-training/`.
      Done when: the owner has recorded a whole training in the gym on the app, through a lost connection too.
- [ ] **116. Changes during a training on iOS.** Add and remove sets, skip, swap and extra exercises, and the offer to save them
      into the routine at the finish.
      Scope: Session tracking → Mid-session changes; Swapped and extra exercises.
      Design: `screens/ExercisePicker.jsx`.
      Spec: `specs/116-ios-session-changes/`.
      Done when: every mid-session change of the web app works on iOS, with tests of the rules on when each is offered.
- [ ] **117. Rest end on a locked screen.** A local notification when the rest ends with the app in the background or the screen
      locked.
      Decide in the spec: whether a Live Activity shows the countdown on the lock screen too; and how it goes with the
      account's rest-timer sound setting.
      Watch for: the notification being removed or moved when the rest is skipped, changed or restarted; and the app
      working without the permission.
      Scope: Session tracking → Rest timer.
      Design: none.
      Spec: `specs/117-ios-rest-notification/`.
      Done when: the owner's locked iPhone says that the rest is over, at the right time.
