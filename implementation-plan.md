# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 85). Later milestones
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

Tasks 1–79 and 81 (Milestones 0 to 3, Removing registration, Start page, Strava activities, Body measures, Measures
page, Progress charts, Chart improvements, FTP, Chart details on hover and Security headers) are in
`docs/history/completed-tasks.md`; task 80 was removed. When every task of a milestone is ticked, move the milestone
there.

New tasks go below, under the milestone they build.

## Measures chart periods

- [ ] **82. First periods on the Measures page.** "Changes over time" opens on 3 months and the FTP chart on All
      (2026-12-23); both open on 1 year since task 78. The charts on the Progress page stay on 1 year.
      Web only: the periods each chart offers don't change, only the one it opens on. `firstPeriod`
      (`features/charts/chart-periods.ts`) is shared by every chart today, so the two Measures charts need their own.
      Watch for: the tests and the demo that expect 1 year at first on this page (`measures.spec.ts`, the cards' specs,
      `e2e/measures.spec.ts`, `e2e/demo.spec.ts`), and the notes that say every chart opens on 1 year
      (`features/charts/CLAUDE.md`, and Progress in the scope).
      Scope: Body measures (Changes over time, FTP chart); Progress (Periods).
      Design: no new UI.
      Spec: `specs/082-measures-first-periods/`.
      Done when: component tests see the Measures page ask for 3 months of changes and all FTP results first, with those
      periods picked in the switches, and the Progress charts still ask for 1 year; and the end-to-end tests pass.

## FTP with weight

- [ ] **83. Weight in the FTP form.** "Add FTP" gets a second required field, the weight in kg (20–400, at most 2
      decimals, as a weighing's). Saving adds two ordinary entries with the form's date: the FTP result and a weighing,
      which counts in the week's average and the chart like any other (2026-12-24).
      Every W/kg then uses the weight of the result's own date; of two weighings on it, the one added later. This
      replaces task 78's rule (the average of the test's week, or of an earlier one). A date without a weighing (a
      result from before this task, or from an older client) has only the watts. The owner deletes the results they have
      and adds them again with weights, so nothing is migrated.
      If the form's date has a weighing, its weight is filled in at first. Another date fills in that day's weight, but
      never replaces one the user typed. A filled-in weight saved unchanged adds no second weighing.
      Deleting a date's only weighing when the date has an FTP result deletes the result too: the confirmation says so
      first; confirming deletes both, Cancel neither. With another weighing left on the date, only the weighing goes,
      with today's confirmation. Deleting an FTP result keeps the weighing.
      API: one request saves both entries or neither. The weight is required in the form but optional in the request,
      so older clients still work. The form needs the weight of any date, and the overview has only the last five added.
      The dialog has to know that the FTP goes too, and the delete removes both or neither; a delete from an older
      client, which didn't warn, still removes the weighing alone. No new column, and the export stays as it is.
      Watch for: the domain cases (`contracts/domain-cases/ftp-chart.json`), changed before the code, with the weights
      now in the order they were added; `FindLatestAsync` (`FtpEndpoints.cs`), which reads a whole week's weights; and
      the demo, whose four results each need a weighing on their date.
      Scope: Body measures (the kinds of entry, The latest FTP, FTP chart); Accounts (demo).
      Design: no mockup; the field looks as in the "Add weight" dialog.
      Spec: `specs/083-ftp-weight/`.
      Done when: domain cases cover the W/kg from the date's weight, from the later of two, and none without a weighing
      on the date; API tests see both entries saved, neither when one is refused, no second weighing for an unchanged
      weight, a request without a weight still accepted, and a date's only weighing deleted together with its FTP;
      component tests see the field required, filled in from the date's weighing and left alone once typed in, and the
      confirmation name the FTP only when it goes too; and an end-to-end test adds a result with its weight, sees the
      W/kg and the weighing, and deletes both through the weighing.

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
      Watch for: the tests that expect the old name. Activities already uploaded keep it (uploads are one-shot).
      Scope: Strava (What is sent).
      Design: no new UI.
      Spec: `specs/084-strava-recording-app/`.
      Done when: a unit test sees "workouterr.app" as the file's creator, and a real session uploaded to Strava shows
      it as the recording app, or the request to Strava is sent and the scope says what is shown until it is accepted.
