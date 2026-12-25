# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 91). Later milestones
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
