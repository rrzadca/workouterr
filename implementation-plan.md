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

Tasks 1–79 and 81–83 (Milestones 0 to 3, Removing registration, Start page, Strava activities, Body measures, Measures
page, Progress charts, Chart improvements, FTP, Chart details on hover, Security headers, Measures chart periods and FTP
with weight) are in `docs/history/completed-tasks.md`; task 80 was removed. When every task of a milestone is ticked,
move the milestone there.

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

## FTP chart in W/kg

- [ ] **85. W/kg on the FTP chart's axis.** The FTP chart draws the W/kg instead of the watts: the line's height and the
      labels of the y axis are in W/kg (2026-12-24). This replaces task 78's rule that the line and the axis stay in watts.
      The box and the screen readers' table keep both values, and the tile on the Latest card stays as it is.
      The API already gives each point's W/kg (`wattsPerKilogram`), so only the web changes: `ftpScale` and `ftpAxis`
      in `chart-format.ts`, and the card's subtitle, which says "in watts", in both languages.
      Decide in the spec: what happens to a result without a weighing on its date, which has no W/kg to draw (left out
      of the line, and what the card says when no result in the period has one); and the least range the axis covers,
      in place of 40 W.
      Watch for: `axisInSteps`, whose smallest step is 1, while W/kg needs steps such as 0.1 or 0.2, without rounding
      errors in the labels ("3.2 W/kg", "3,2 W/kg" in Polish); and the notes that say the axis is in watts
      (`features/charts/CLAUDE.md`).
      Scope: Body measures (The latest FTP, FTP chart).
      Design: no mockup; the chart keeps its look.
      Spec: `specs/085-ftp-chart-w-kg/`.
      Done when: unit tests see the axis end on whole steps around the W/kg and cover the least range, with its labels
      in both languages; component tests see the line drawn from the W/kg, the box with both values, and a result
      without a W/kg handled as the spec says; and the end-to-end tests pass.

## Smoothed chart lines

- [ ] **86. Smoothed lines on every chart.** Every line chart, on Measures and Progress, draws its lines as smooth curves
      instead of straight segments between the points (2026-12-24). The markers stay on the real values, and the bars
      (the total of all rides) stay bars.
      All these charts share one drawing, `LinesChart` (`features/charts/lines-chart/lines-chart.ts`), so it is one
      change there, with ECharts' `smooth` option, and no switch per chart.
      Decide in the spec: how strong the curve is.
      Watch for: a curve that rises above or dips below the points around it, showing a peak that was never measured, or
      leaves the chart, as the lines aren't clipped (`clip: false`): check unevenly spaced dates, such as FTP results,
      and compare ECharts' `smoothMonotone`; and lines of one or two points, which look as before.
      Scope: Body measures (Changes over time, FTP chart); Progress.
      Design: no mockup; colours, widths and markers stay.
      Spec: `specs/086-smoothed-chart-lines/`.
      Done when: a unit test sees every line of the drawing smoothed and the bars unchanged; the owner has looked at each
      chart in both themes, with no curve passing the values around it noticeably; and the end-to-end tests pass.
