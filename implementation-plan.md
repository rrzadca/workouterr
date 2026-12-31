# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 122). Later milestones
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

Tasks 1–79 and 81–114 (Milestones 0 to 3, Removing registration, Start page, Strava activities, Body measures, Measures
page, Progress charts, Chart improvements, FTP, Chart details on hover, Security headers, Measures chart periods, FTP
with weight, FTP chart in W/kg, Smoothed chart lines, Strava recording app, Yearly ride distances, Latest card: FTP, weight and
BMI, Footer, Top bar, Fitness, fatigue and form, Year on the Progress charts, Trends on the charts, Chart
defaults, All on the measures chart, All on the fitness chart, Top bar and footer always on screen, Lower buttons,
Year summary, Steps of activities on foot, Gym trainings stored once, Fitness chart without fatigue, Volume chart in kilograms,
Measures chart without its button, BMI ranges in a dialog, Total on the bike distances chart, Weight and
measures on separate charts, Total in the middle of the bike distances chart, Colours of the measures and bike
distances charts, Earlier years on the start page, Weights from Garmin, Progression, and Routine changes from a session) are in
`docs/history/completed-tasks.md`; task 80 was removed, and so were tasks 115–119, the Garmin watch app (2026-12-30:
the owner won't use it). When every task of a milestone is ticked, move the milestone there.

New tasks go below, under the milestone they build.

## History by week

Asked for by the owner on 2026-12-31: the History page looks like the start page's week card but shows as many weeks as
fit, with more on scrolling, and on both a session or an activity opens in a dialog.

- [x] **120. Session and activity details in a dialog.** Tapping a session or an activity in the start page's week card opens
      its details in a dialog over the start page, instead of going to History. Built first, so that task 121 uses the same
      dialog.
      The dialog shows what the History page's cards show today: a session with its logged sets, notes and marks, and Edit
      and Delete; an activity read only.
      Decide in the spec: whether Edit and Delete are offered on the start page too (recommended: yes, the same dialog on
      both pages); whether the editor and the delete question open over the details or replace them; and whether the dialog
      has an address, so that a reload keeps it and Back closes it (recommended: yes, `?entry=<id>` as History has now).
      Watch for: the week card, the "This year" card and the plan's suggestion following an edit or a delete; a 409 while
      saving; an entry that no longer exists; a long session scrolling inside the dialog with its buttons in reach, on the
      iPad and on a phone; and focus returning to the tapped entry.
      Scope: Session tracking (the week card; Session history); Strava → Activities in the week. Updated by this task.
      Design: `docs/design/screens/StartScreen.jsx`, `docs/design/screens/HistoryScreen.jsx` (the details).
      Spec: `specs/120-entry-details-dialog/`.
      Done when: component tests cover both kinds, a failed load, an entry that is gone, and the start page after an edit and
      a delete; and an end-to-end test opens a session and an activity from the week card, edits the session and is still on
      the start page.

- [ ] **121. History as weeks.** The History page becomes a card like the week card, filled with as many weeks as fit in its
      height: a row per week, Monday to Sunday, with the same ticks, icons, names and durations or distances under the days.
      The current week is at the top, and scrolling down keeps adding earlier weeks, without buttons. The weeks run on as one
      list, grouped by month, with the month's name on a line between them. Tapping an entry opens task 120's dialog. The
      list beside the details goes away.
      Depends on task 120.
      Decide in the spec: which month a week across two months goes under (recommended: it stays whole, under the month with
      most of its days); whether the month's name stays at the top while its weeks scroll (recommended: yes); whether the
      weekdays' names are written once at the top or in each row (recommended: once, always on screen); weeks with nothing in
      them (recommended: shown, as low rows, so the calendar has no gaps); how the weeks load (recommended: both lists whole,
      as History asks for them today, drawing more weeks as the user scrolls); where the scroll stops (recommended: the week
      of the first entry); the layout on a phone (recommended: the entries in a list under each week, as the week card does);
      and whether the filter (all, sessions, activities) stays (recommended: yes).
      Watch for: the week's row being one component shared with the week card, not a copy; the first weeks filling a tall
      screen, so there is always something to scroll until the history ends; the scroll staying in place when more weeks
      appear, and after the dialog closes, an edit or a delete; the year in a month's name when it isn't the current one;
      smooth scrolling on the iPad with over a thousand activities; reaching earlier weeks with a keyboard or a screen reader;
      the footer staying on screen; one of the two lists failing while the other shows; an empty history; and
      `/history?entry=<id>` still opening its entry, however old.
      Scope: Session tracking (Session history); Strava → Activities in the history. Updated by this task.
      Design: `docs/design/screens/StartScreen.jsx` (the week card); `HistoryScreen.jsx` no longer applies to the list.
      Spec: `specs/121-history-weeks/`.
      Done when: unit tests cover the weeks grouped by month (a week across two months, across two years, a month with nothing
      in it); component tests cover the first weeks filling the card, more weeks on scrolling, the end of the history, the
      filter, an empty history and one list failing; an end-to-end test scrolls to an earlier month, opens an entry, closes it
      and is still at that week; and the owner has scrolled the whole history on the iPad.
