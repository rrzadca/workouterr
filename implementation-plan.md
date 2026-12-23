# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 76). Later milestones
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

Tasks 1–72 (Milestones 0 to 3, Removing registration, Start page, Strava activities and Body measures) are in
`docs/history/completed-tasks.md`. When every task of a milestone is ticked, move the milestone there.

New tasks go below, under the milestone they build.

## Measures page

- [ ] **73. One card for the week's average weight and the last measures.** The Measures page's two cards, Weight and
      Measures, become one across the page's width, above the Changes over time chart. It shows only the current week's
      average weight and the last value of each measure (chest, arm, waist, leg) with its date, and two buttons, Add
      weight and Add measures, which open today's dialogs. Both lists of the last five entries leave the page.
      The weight keeps the Weight card's highlighted tile as it is: the week, the average in large digits, the number of
      entries and the difference from the week before. The measures keep their tiles. A week with no weight yet shows
      the last week that has one, labelled with its dates.
      Tapping the weight's tile opens a dialog with the list of weighings, and tapping a measure's tile one with the
      list of measures entries. Each row has its date, its values and today's Delete with its confirmation, so a
      mistyped entry is still corrected there. The tiles are real buttons, for the keyboard and screen readers, and
      look like something to tap.
      `GET /api/body` already gives the tiles (`weightWeek`, `lastMeasures`) and the last five entries of each kind.
      The list under the chart, a row per line with its value, change and date, goes too. The screen readers' table of
      every point stays. The list is also the chart's only legend and the only place a tap shows the real values, so two
      things take over: one line of markers and names under the chart, and a small box at the tapped date with the
      values in kg and cm and their changes. The charts of tasks 74 and 75 get the same look, so this task is built
      first.
      Decide first, and record in the scope: how far back the dialogs go (recommended: the last five added, as today's
      lists, with no API change; every entry, by date, needs a new endpoint through the `api-change` skill, with
      paging).
      Decide too: whether every measure's tile opens the same list, with whole entries (recommended: yes, as an entry
      is deleted whole); whether the dialog stays open after a delete, and what it does when the last entry goes; what
      the card shows before the first weight or the first measures, and for a measure never taken (recommended: a
      dash, and nothing to tap until there is an entry); and how the card is laid out on the iPad and on a phone, where
      two buttons and the title don't fit on one line.
      Scope: Body measures (the two cards become one; replaces "Each card lists its last five added entries" and, in
      Changes over time, "Under the chart, a row per line").
      Design: not in the mockups; built from the existing tiles, cards and tokens (`docs/design/README.md`).
      Spec: `specs/075-measures-card/`.
      Done when: component tests cover the card with both kinds, only one and none, a week with no weight yet, each
      button and each tile opening its dialog, by tap and by keyboard, the card and the chart following an added entry
      and one deleted in a dialog, and the chart without the list, its lines still named and a tap still showing the
      real values; the API tests pass (unchanged if the dialogs show the last five); and the end-to-end tests of the
      Measures page, changed to the one card, add weights and measures, see the week's average and the last measures,
      open both lists and delete a mistyped entry, in both themes and languages, on an iPad-sized and a phone-sized
      viewport.

## Progress charts

- [ ] **74. Volume chart of the chosen exercises.** The exercise editor gets an option "Show in progress". The Progress
      page loses its exercise select and shows one line chart instead, the volume of every exercise with the option on,
      a line each, drawn as on the Measures page (tasks 72 and 73): periods, one line of markers and names as the
      legend, a tap showing a small box with the real values at that date, a table for screen readers, no list of values
      under the chart.
      The option is a new column on the exercise (a migration, off for existing exercises) and an optional field of the
      exercise request and response, through the `api-change` skill; a request without it keeps the stored value, as
      with the Strava exercise type, so an older client never clears it. It can be changed at any time, and the export
      holds it. The chart's points come from a new endpoint, worked out in C# from the logged sets of finished sessions
      (Σ weight × reps, as today's volume), test-first through the `domain-rule` skill.
      `ChangesChart` and `ChangesCard` are tied to the five body lines (`chart-lines.ts`, `BodyChartResponse`): make the
      drawing take any list of lines (name, colour, marker, points, axis format) and move it out of `measures/`, so both
      pages share it. It stays the only file that imports ECharts, in its `@defer` block. The Measures page looks and
      works as before.
      Decide first, and record in the scope: what an exercise without a volume does, as only WEIGHT + REPS has one
      (recommended: the option is offered for WEIGHT + REPS only; otherwise a volume needs a definition for REPS, TIME
      and WEIGHT + TIME); whether a line shows kg or the change in % since its first value in the period, as Measures
      does (recommended: %, with kg in the tapped box, as a leg press would flatten a lateral raise), and then what a
      first volume of 0 kg does; whether a point is a session or a week's total; how many exercises can be on at once
      and the colours and markers of that many lines, in both themes (recommended: a limit of about 8, enforced by the
      API).
      Decide too: what goes with the select. It also picks the top set bars and the rep-max table, which no other page
      shows (recommended: both go, the "Personal records" list with every exercise's best stays, and
      `GET /api/progress/exercises/{id}` stays in the API for older clients). Whether an archived exercise with the
      option on keeps its line; what the page says when no exercise has it on, as for everyone right after the deploy
      (recommended: a message with a link to Exercises); and which of the demo template's exercises have it on.
      Scope: Exercises; Progress (replaces the per-exercise chart); Accounts (Export all data, Demo accounts); the
      Charts line of the tech stack ("The progress page's bars stay plain HTML").
      Design: `screens/ProgressScreen.jsx` for the page, but its select and bars are replaced by the Measures chart; the
      option from the editor's existing fields.
      Spec: `specs/073-exercise-volume-chart/`.
      Done when: domain tests cover the points against hand-computed ones (several exercises, one twice in a session, a
      failed attempt, a first volume of 0, one point, none); API tests cover the option (saved, kept when left out,
      refused where not allowed, the limit), the points (only exercises with it on, only finished sessions, the
      period's edges) and that a user never sees another's; component tests cover the editor's option and the page with
      several lines, one and none; the Measures tests pass with unchanged expectations; the initial bundle stays within
      its budget; and an end-to-end test turns the option on for two exercises, sees both lines and the real values
      after a tap, turns one off and sees it gone, in both themes and languages, on an iPad-sized and a phone-sized
      viewport.

- [ ] **75. Distance charts of rides and of walks and runs.** Two more charts on the Progress page, under the volume
      chart, from the stored activities (Strava archive, Garmin) and drawn with task 74's shared chart, with the same
      legend line and tapped box and no list of values under it.
      **Bike distances**: a line each for ride, gravel ride, MTB ride, e-MTB ride and virtual ride (`Ride`,
      `GravelRide`, `MountainBikeRide`, `EMountainBikeRide`, `VirtualRide`).
      **Walking and running distances**: a line each for walks, treks and runs (`Walk`, `Hike`, `Run`).
      The API adds up the distances per sport and period of time, on the activities' stored local start dates, and gives
      them in km from exact decimals: a new endpoint through the `api-change` skill, its rules test-first through the
      `domain-rule` skill. No schema change. The axis shows km from 0, not a change in %, as every line has one unit.
      Check first: a Polish archive's name for a gravel, MTB or e-MTB ride isn't in `strava-sport-types.json` yet, so
      such a ride was imported with no sport type and would be missing from its line. If the owner's archive has any,
      add their names as written there; importing the archive again then gives those activities their type.
      Decide first, and record in the scope: what a point is (recommended: the total of a week, Monday to Sunday, for 3
      months, and of a month for 1 year and All) and whether a week or month without that sport is a 0 (recommended:
      yes, as a joined line would hide the break); whether the current, unfinished one shows; whether each chart has its
      own period switch or the page has one for all three.
      Decide too: where the sports that are close to these go (recommended: `TrailRun` and `VirtualRun` count as runs;
      `EBikeRide`, `Handcycle` and `Velomobile` are left out); whether a line without any distance in the period is
      hidden, with its name in the legend; the rounding of km; the colours and markers, in both themes; the names in
      both languages; what a user without activities sees (recommended: neither chart); and whether the demo's
      activities, only rides, runs and walks over a few weeks, need more sports.
      Scope: Progress; Strava → Activities in the history and Garmin → Sport (where the types come from); Accounts (Demo
      accounts).
      Design: not in the mockups; built from the Measures chart and the existing cards (`docs/design/README.md`).
      Spec: `specs/074-distance-charts/`.
      Done when: domain tests cover the totals against hand-computed ones (two activities in one week, an empty week, a
      year's edge, rounding, none); API tests cover each sport on its own line, a sport that has none, an activity
      without a distance, one near midnight counted on its local date, both sources, the period's edges, and that a user
      never sees another's; component tests cover both charts with several lines, one and none, and one chart failing to
      load while the others still show; and an end-to-end test sees the demo's rides on one chart and its walks and runs
      on the other, with the km after a tap, in both themes and languages, on an iPad-sized and a phone-sized viewport.
