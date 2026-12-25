# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 93). Later milestones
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

Tasks 1–79 and 81–87 (Milestones 0 to 3, Removing registration, Start page, Strava activities, Body measures, Measures
page, Progress charts, Chart improvements, FTP, Chart details on hover, Security headers, Measures chart periods, FTP
with weight, FTP chart in W/kg, Smoothed chart lines, Strava recording app and Yearly ride distances) are in `docs/history/completed-tasks.md`;
task 80 was removed. When every task of a milestone is ticked, move the milestone there.

New tasks go below, under the milestone they build.

## Latest card: FTP, weight and BMI

- [ ] **88. FTP first, BMI, body details in Settings.** The "Latest" card on the Measures page shows three tiles, in
      this order: FTP, weight, BMI. The chest, arm, waist and leg tiles go: those values are shown only on "Changes over
      time" (2026-12-25). "Add measures" stays, as the chart needs its entries.
      Settings gets a new section with the user's height, gender and age. The app stores none of them yet: a migration,
      and the API through the `api-change` skill.
      BMI is the weight in kilograms divided by the square of the height in metres. The API works it out, never stored,
      test-first. The overview keeps answering the last measures, for older clients.
      Decide in the spec: whether the age is stored as a date or year of birth (recommended: the year, as a stored age
      goes out of date); the choices for gender, and what gender and age are used for, as the BMI needs only the height;
      whether each field can be left empty and cleared (recommended: yes); the limits, with the height in cm; which
      weight counts (recommended: the week's average, as on the weight's tile); its rounding (recommended: one decimal,
      halves away from zero); what the BMI tile shows without a height or a weight, and what a tap on it does; whether
      it names a range such as "normal" (recommended: no, only the number); where a mistyped measures entry is deleted,
      as its list opens from the tiles that go (recommended: a button on "Changes over time" that opens the same list);
      and whether the Add buttons follow the tiles' order.
      Watch for: `columnsClass` and `noMeasuresClass` in `LatestCard`, and the phone's rows; an account without an FTP,
      whose first tile is the weight; the focus after a list closes (`focusTile`); and the three fields as personal
      data: the consent and privacy texts, the export, account deletion, the demo, and none of them in the logs.
      Scope: Body measures; Accounts (settings, export, demo).
      Design: not in the mockups; built from the existing tiles and Settings cards (`docs/design/README.md`).
      Spec: `specs/088-latest-card-bmi/`.
      Done when: tests cover the BMI against hand-computed values (rounding, no height, no weight); API tests cover the
      three fields' limits, clearing them, the export, and that a user never sees another's; component tests cover the
      Settings section and the tiles' order with and without an FTP, a height and a weight, and that no measure has a
      tile; a measures entry can still be deleted; and the end-to-end tests pass, in both themes and languages, on an
      iPad-sized and a phone-sized viewport.

## Footer

- [ ] **89. Footer.** The app gets a footer with links to the privacy policy (`/privacy`) and the terms (`/terms`), and
      a copyright line: "©" and a link to https://radinf.pl. One component, web only: no API change.
      Decide in the spec: which pages show it (recommended: the pages in the shell except the live session, where it
      takes room and invites a mistaken tap; the login and password pages; and the legal pages); whether it sits at the
      end of the page's content or stays on screen (recommended: at the end, and at the bottom of the screen on a short
      page); whether it replaces the links on the login page and in Settings (recommended: yes, so each page has them
      once); the copyright's wording (recommended: "© <year> radinf.pl", the whole address as the link) and its year
      (recommended: the current one); and whether radinf.pl opens in a new tab (recommended: yes, so the app stays
      open).
      Watch for: `main` in `shell.html` is what scrolls, not the window, so a short page needs its height filled for the
      footer to reach the bottom; the consent page, whose own links open in a new tab to keep the ticks; the legal
      page's link back to the app; tap targets on the iPad; and the tests that look for the links on the login page and
      in Settings.
      Scope: Non-functional requirements (privacy: where `/privacy` and `/terms` are linked from, updated by this task).
      Design: not in the mockups; built from the existing tokens and `LegalLinks` (`docs/design/README.md`).
      Spec: `specs/089-footer/`.
      Done when: component tests cover the three links, their addresses and the copyright line; tests cover which pages
      show the footer and that the live session doesn't, if the spec keeps it out; and the end-to-end tests pass, in
      both themes and languages, on an iPad-sized and a phone-sized viewport, on a short page and on one that scrolls.

## Top bar

- [ ] **90. Smaller buttons in the top bar.** The add buttons in the top bar of Exercises, Routines and Plans fill
      almost its full height: they are `size="lg"` (56 px) in a 60 px bar (`h-toolbar`). They get smaller, with clear
      space above and below. Web only: no API change.
      Decide in the spec: the size (recommended: `sm`, 44 px, the smallest touch target the scope allows, which leaves
      8 px above and below; the bar's height stays); whether the Active / Archived switch beside the button shrinks
      with it (recommended: yes, so the two match); and whether Discard and Finish session in the live session's bar
      (the default size, 48 px) change too (recommended: no, as they are tapped mid-workout).
      Watch for: the font size, which may change with the button's size; the bar's second row on a phone
      (`phone:flex-wrap`); and the buttons outside the bar, which keep their size, so the size changes on these
      buttons and not in the `--rad-control-height-*` tokens.
      Scope: Non-functional requirements (controls at least 44 px tall).
      Design: the mockups' toolbar, scaled for touch (`docs/design/README.md`).
      Spec: `specs/090-top-bar-buttons/`.
      Done when: the add buttons on the three pages are the chosen height, at least 44 px, and look right beside the
      title and the switch, in both themes and languages, on an iPad-sized and a phone-sized viewport; and the
      end-to-end tests pass.

## Fitness, fatigue and form

- [ ] **91. Fitness, fatigue and form chart.** A chart on the Progress page like Strava's "Fitness & Freshness", from
      all finished sessions and stored activities (Strava archive, Garmin). Every session and activity gets a training
      load, one number for how hard it was; a day's load is their sum. Fitness is the load's exponentially weighted
      average over 42 days, fatigue over 7 days, and form is fitness minus fatigue. The API works them out from the
      whole history, never stored, test-first (the `domain-rule` skill); a new endpoint through `api-change`. After
      task 88, whose gender and age the load can use.
      Decide in the spec: the load of an activity with a heart rate (recommended: Banister's TRIMP, from the moving
      time, the average heart rate, and the user's resting and maximum heart rate); where those two come from
      (recommended: two optional fields in Settings, the maximum estimated from the age when empty); the load of an
      activity without a heart rate, and of any while those values are missing (recommended: the moving time times a
      fixed intensity per sport); the load of a gym session, which has no heart rate (recommended: its duration, with
      a cap, times one fixed intensity, on the same scale, as volume in kg can't be compared with a ride); whether
      form uses the same day's values or the day before's (recommended: the same day's, so the three numbers add up);
      the rounding; the periods (recommended: 3 months and 1 year, as on the other charts); what the box shows on a
      tap (recommended: the three numbers and the day's sessions and activities with their loads); whether form gets a
      label such as "fresh" or "tired" (recommended: no, only the number); and how the card says it is an estimate.
      Watch for: days without training, which count as a load of 0; the first weeks of a history, where fitness is
      still building up from 0; a session left open for hours, whose duration means nothing; the average heart rate,
      which understates intervals; a heart rate of 0 in the archive, which means none; days by the local start date;
      form, which goes below 0, so the axis must too; the numbers, which won't match Strava's, as its formula isn't
      public and power isn't stored; the resting and maximum heart rate as personal data (consent and privacy texts,
      export, account deletion, demo, no logs); and the privacy policy's "no profiling", to be checked against this.
      Scope: Progress (a new part, written by this task); Strava → Archive import; Garmin; Accounts (settings, export,
      demo); Non-functional requirements (privacy).
      Design: not in the mockups; built from the existing charts (`docs/design/README.md`).
      Spec: `specs/091-fitness-form-chart/`.
      Done when: shared domain cases cover the loads (with and without a heart rate, a gym session, the cap) and the
      three values against hand-computed numbers (a day off, two on one day, an empty history); API tests cover the
      new fields' limits, clearing them, the export, and that a user never sees another's data; component tests cover
      the chart, its periods and its box; and the end-to-end tests pass, in both themes and languages, on an
      iPad-sized and a phone-sized viewport.

## Year on the Progress charts

- [ ] **92. Pick a year on the Progress charts.** Every chart on the Progress page gets a select with the calendar
      years, from the year of the user's oldest activity to the current one. Picking a year shows that year's values,
      January to December, in place of the last 3 months or 1 year. Today anything older than a year is on no chart but
      "Bike distance by year". Each chart keeps its own choice, as with the periods. The API works the values out,
      test-first (the `domain-rule` skill); the year goes through `api-change`.
      Decide in the spec: what the oldest activity is (recommended: the earliest finished session or stored activity,
      one list for every chart, so a year can be empty on one of them and the card says so); how the select and the
      period's switch work together (recommended: the select beside the switch, with "Year" as its empty choice; picking
      one clears the other); the order of the years (recommended: oldest first); what "Bike distance by year" does, as it
      already has a bar for every year (recommended: with a year picked, its rides by month, and a choice that goes back
      to all years); the step of a picked year on the distance charts (recommended: months); where the volume chart's
      change in % starts (recommended: at each line's first point in the year, as in a period); whether the axis runs
      the whole year or ends today for the current one (recommended: ends at the current month); whether the choice is
      kept after leaving the page (recommended: no, like the periods); and whether the chart of task 91 gets the select
      too (recommended: yes, in whichever of the two tasks is built last).
      Watch for: `period`, required by the endpoints today, which older clients keep sending; a year that isn't one or
      is out of range (400); a year's edges by the local start date, 1 January exactly, not the Monday of its week as
      for the periods; 0 km in the months before the first distance ever; `ChartCard`, shared with the Measures page,
      whose charts don't get the select; the marked date, forgotten when the year changes; the titles in the box, which
      need the year; the card's header on a phone, with a title, a switch and a select; and the demo, whose data covers
      one or two years.
      Scope: Progress (Volume chart, Distance charts: the periods, and "what is older than a year is on no chart",
      updated by this task); Accounts (demo).
      Design: not in the mockups; built from the existing charts and the select of `@rrzadca/radinf-ui`
      (`docs/design/README.md`).
      Spec: `specs/092-progress-chart-years/`.
      Done when: shared domain cases cover a picked year (its first and last day, a year without data, the current year,
      the change in % from the year's first point); API tests cover the list of years (sessions only, activities only,
      neither), a wrong year, an older client's request without one, and that a user never sees another's data;
      component tests cover the select, going back to a period and an empty year; and the end-to-end tests pass, in both
      themes and languages, on an iPad-sized and a phone-sized viewport.
