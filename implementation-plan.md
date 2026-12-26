# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 101). Later milestones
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

Tasks 1–79 and 81–95 (Milestones 0 to 3, Removing registration, Start page, Strava activities, Body measures, Measures
page, Progress charts, Chart improvements, FTP, Chart details on hover, Security headers, Measures chart periods, FTP
with weight, FTP chart in W/kg, Smoothed chart lines, Strava recording app, Yearly ride distances, Latest card: FTP, weight and
BMI, Footer, Top bar, Fitness, fatigue and form, Year on the Progress charts, Trends on the charts, Chart
defaults, and All on the measures chart) are in `docs/history/completed-tasks.md`; task 80 was removed. When every task of a milestone is ticked, move the milestone there.

New tasks go below, under the milestone they build.

## No year on two charts

- [ ] **96. No select of a year on "Fitness, fatigue and form" and "Volume".** Both charts lose the select with the
      calendar years (task 92) and keep their periods, 3 months at first and 1 year. The two charts of distances keep
      theirs. The API still takes a `year` for both, for tabs left open, so the web app alone changes.
      Decide in the spec: whether what is older than a year may then be seen on neither chart (recommended: yes, as
      before task 92, without bringing "All" back).
      Watch for: `ChartChoice` and `lastAnswerOf`, shared with the distance charts, which still need the year;
      `ChartCard`, whose select must stay away without years; what the two cards do only for a picked year ("Nothing in
      2024.", the fitness card that stays without days); texts that no chart uses any more; and the tests, the demo's
      among them, that pick a year on either chart.
      Scope: Progress (Picking a year; Fitness, fatigue and form; Volume chart). Updated by this task.
      Design: not in the mockups; built from the existing charts (`docs/design/README.md`).
      Spec: `specs/096-no-year-on-two-charts/`.
      Done when: component tests cover both charts without the select, also for a user with older years, and the distance
      charts with it; and the end-to-end tests pass, in both themes and languages, on an iPad-sized and a phone-sized
      viewport.

## Top bar and footer always on screen

- [ ] **97. Only the content scrolls.** On every page in the shell the top bar and the footer stay on screen, and the
      content between them scrolls. Today it depends on the page: on Home, Exercises, Routines, Plans, Settings and the
      live session the top bar and the footer scroll away with the content; on Progress and Measures the top bar stays
      and the footer scrolls away; on History both stay. Web only: no API change. Phones are out of scope: they get the
      same layout, with nothing designed or tuned for them.
      Decide in the spec: whether the frame lives once in the shell or a shared layout component, instead of in each
      page (recommended: yes, so a new page gets it without doing anything and `ownFooter` goes away); and whether the
      pages outside the shell (login, password, consent, legal, unreachable), which have no top bar, keep their footer at
      the end of the content (recommended: yes).
      Watch for: the live session, whose rest timer and exercise list are sticky and sized to the whole screen
      (`100dvh` in `session.html`), and whose legal links, now always in reach mid-workout, must keep opening in a new
      tab; History, whose list and details scroll separately; a page opened from another one, which must start at its
      top; the keyboard on the iPad, which must not hide the field being typed in; and the tests that expect the footer
      at the end of the content (`e2e/footer.spec.ts`, `shell.spec.ts`, `page.testing.ts`).
      Scope: Non-functional requirements (Footer: "at the end of the page's content" changes; iPad). Updated by this
      task, with the footer's notes in `web/CLAUDE.md`.
      Design: not in the mockups; built from the existing top bar and footer (`docs/design/README.md`).
      Spec: `specs/097-fixed-top-bar-and-footer/`.
      Done when: end-to-end tests check on every page in the shell that the top bar and the footer stay in place while a
      long page scrolls to its end, with nothing hidden behind them, in both themes and languages, on an iPad-sized
      viewport (landscape and portrait); and the live session is checked on the real iPad.

## Lower buttons

- [ ] **98. No button higher than 44 px, except on the login page.** Every button in the app is 44 px high, as those in
      the top bars are since task 90; today most are 48, 56 or 64 px (radinf-ui's `md`, `lg` and `xl`). That includes
      the live session: its buttons go from about 56 px to 44 px. The login page keeps its sizes. 44 px stays the lowest
      too, so nothing gets harder to tap than the top bars' buttons. Web only: no API change.
      Decide in the spec: whether the other pages outside the shell (password reset, email change, consent,
      unreachable) and the demo's language dialog, opened from the login page, keep their sizes with it (recommended:
      no, only what is on the login page itself); whether list rows and tiles that are buttons (a session in History, a
      plan, an exercise, the latest measures) are left out (recommended: yes, they are as high as their text); whether
      inputs and selects keep their height (recommended: yes, except a select in one row with buttons, which matches
      them); and whether the size is set on each button, as in task 90, or once for all (recommended: `size="sm"` on
      each, with a check that rejects another size outside the login page).
      Watch for: the height tokens in `rad-theme.css`, shared by buttons and inputs, so lowering them would shrink the
      inputs too; buttons without a `size`, which are `md` (48 px); the text of `lg` and `xl`, which gets smaller; a label
      that wraps to two lines, in Polish or on a phone, and makes its button higher; buttons beside an input (the
      steppers, a set's line); and `e2e/top-bar.spec.ts`, which expects a routine's Start button to stay 56 px.
      Scope: Non-functional requirements (controls "about 56 px on the live session screen" changes). Updated by this
      task, with "Touch sizes" in `docs/design/README.md` and the top bar's note in `web/CLAUDE.md`.
      Design: differs from the mockups' sizes as the top bars' buttons do (`docs/design/README.md`).
      Spec: `specs/098-lower-buttons/`.
      Done when: end-to-end tests measure the buttons on every page and in the dialogs at 44 px, and the login page's at
      their present size, in both languages, on an iPad-sized and a phone-sized viewport; pictures in both themes are
      there for the owner to look at; and the touch targets check (`docs/ipad-checklist.md`, 4) passes on the real iPad.

## Year summary

- [ ] **99. A card on the start page sums up the current year.** It shows the year so far, from January 1, in four parts:
      bike rides (distance and elevation gain), hikes (distance and elevation gain), walks (distance and total time) and
      weight training (the number of trainings). The activities are the stored ones (Strava archive, Garmin), the
      trainings the finished gym sessions, each counted by its local start date. The API adds them up, in one new
      endpoint.
      Decide in the spec: which rides count (recommended: the six kinds of "All rides", so the distance is that of the
      current year's bar on "Bike distance by year"); whether weight training recorded outside the app, stored as an
      activity, counts beside the gym sessions (recommended: yes, as sessions and their own uploads or recordings are
      already kept from being stored twice); whether a walk's time is its moving or its elapsed time (recommended:
      moving, as in the week and the history); what a part with nothing this year shows (recommended: 0, so the card
      keeps its shape, and on January 1 too); and where the card stands (recommended: last, under the session in
      progress or the suggested routine, so Start stays where it is).
      Watch for: activities without a distance, an elevation gain or a time, which add nothing; exact sums, rounded once,
      as on the distance charts; a session in progress, which doesn't count; the year, which is the user's, not the
      server's, and changes with the page open; a card that fails to load, which must not hide the rest of the page; and
      the demo, whose history is relative to its creation day, so in January its card is almost empty.
      Scope: Session tracking (the start page), Progress (Distance charts), Strava (Activities in the week). Updated by this
      task.
      Design: not in the mockups; built from the start page's existing cards (`docs/design/README.md`).
      Spec: `specs/099-year-summary/`.
      Done when: API tests cover each part's sum, the kinds of sport that count, the edges of the year by local date,
      missing values and another user's data; component tests cover the card with, without and failing to load its data;
      and an end-to-end test shows it on the demo's start page, in both themes and languages, on an iPad-sized and a
      phone-sized viewport.

## Steps of activities on foot

- [ ] **100. Activities on foot come with their number of steps, from Garmin and from the Strava archive.** Garmin's sync
      and the archive's import also read and store the steps of an activity such as a walk or a hike, and its card in the
      history shows them beside the distance and the times. An activity without steps shows none, as with any other
      missing value. It needs a migration (a new optional column) and a new optional field in the activity's details and
      in the export. The archive's column is "Total Steps" ("Całkowita liczba kroków" in Polish).
      Decide in the spec, after checking on the owner's account that the Personal API's activity list gives the steps, in
      which field and for which sports, and in the owner's archive which activities have them: which sports keep them
      (recommended: walks, hikes and runs, with their kinds, so a ride or a gym training never shows steps); whether an
      archive without the column is still accepted (recommended: yes, as with the bike and the tags); and whether the
      history's rows and the week card show them (recommended: no, only the activity's card).
      Watch for: activities already stored: the archive's get their steps when it is imported again, Garmin's only as far
      back as the next sync reads (14 days), unless one longer read is made; an activity in both sources, whose copy
      stored first stays and never takes the other's steps; whether Garmin and Strava count the same thing (steps, not
      strides); a missing or odd value, which must not fail the whole sync or import; and the demo, whose activities have
      no steps unless its template gets some.
      Scope: Garmin (Kept per activity), Strava (Archive import, Activities in the history). Updated by this task.
      Design: not in the mockups; one more value on the activity's card (`docs/design/README.md`).
      Spec: `specs/100-activity-steps/`.
      Done when: API tests cover, for both sources, steps stored, updated and missing and a sport that keeps none, an
      archive in each language and one without the column, and the details and the export with steps; component tests
      cover the card with and without steps, in both languages; the contract checks show only additions; and in
      production a new walk from the owner's watch shows the same steps as Garmin Connect, and the owner's archive,
      imported again, gives its walks theirs.
