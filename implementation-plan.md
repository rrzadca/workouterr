# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 82). Later milestones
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

Tasks 1–77 (Milestones 0 to 3, Removing registration, Start page, Strava activities, Body measures, Measures page,
Progress charts and Chart improvements) are in `docs/history/completed-tasks.md`. When every task of a
milestone is ticked, move the milestone there.

New tasks go below, under the milestone they build.

## FTP

- [ ] **78. FTP on the Measures page.** FTP (functional threshold power) is the power in watts a rider can hold for
      about an hour. The owner does an FTP test from time to time (2026-12-23) and wants to save each result and see
      the progress on a chart.
      A third kind of entry beside the weight and the measures: a date and the FTP in whole watts, added and deleted
      like them. A new table (one migration), new optional fields in the body overview and new endpoints through the
      `api-change` skill, chart points test-first through the `domain-rule` skill. The export and the demo data get it
      too.
      Decide first, and record in the scope: where the progress shows (recommended: a chart of its own on the Measures
      page, in watts, as the chart there shows changes in % and a rising FTP is a different story from a waist);
      its periods (tests are rare, so 3 months often holds one point or none; recommended: 1 year at first, and whether
      this chart alone gets "All" back, which task 76 took off every chart); what is entered (recommended: the final
      FTP, not the test's average power with the app taking 95% or 75% of it); the limits (recommended: 50–600 W); and
      where the latest value stands (recommended: a sixth tile on the Latest card, with its date).
      Decide too: whether W/kg shows beside the watts, from the average weight of the test's week (recommended: not
      now); and whether the privacy policy and the consent text, which name body measures, must name FTP.
      Scope: Body measures; Progress (the periods); Accounts (consent, export, demo accounts).
      Design: not in the mockups; built from the Latest card and the shared chart card (`docs/design/README.md`).
      Spec: `specs/078-ftp/`.
      Done when: domain tests cover the chart's points (none, one, two on one date, the period's edges); API tests cover
      adding, the limits, a future date, deleting, the export, and that a user never sees another's; component tests
      cover the tile, the form, the list and the chart with several tests, one and none; and an end-to-end test adds an
      FTP result, sees it on the tile and the chart, and deletes it, in both themes and languages, on an iPad-sized and
      a phone-sized viewport.

## Chart details on hover

- [ ] **79. Chart details on hover.** On every chart, the box with a date's values opens only after a click. With a
      mouse or a trackpad the owner wants it on hover (2026-12-23). An iPad's finger can't hover, so a tap stays:
      this adds a way to open the box, it doesn't replace one.
      With a mouse, the line and the box follow the pointer to the nearest date with a point, and close when it leaves
      the drawing. The event's `pointerType` tells a mouse from a finger, not the device: an iPad can have a trackpad.
      Web only, in the shared chart (`LinesChart`, `ChartCard`), so every page's chart gets it.
      Decide first, and record in the scope: what a mouse click does (recommended: nothing; today a second click on the
      marked date closes the box, so a click after hovering would close what the hover opened); whether an Apple Pencil
      that hovers counts as a mouse (recommended: no, it taps like a finger); and what a hover does to a box a tap left
      open (recommended: takes it over, so there is only ever one).
      Watch for: the box changing only when the nearest date does, not on every move; no flicker as the box moves under
      the pointer; and no box opening while another period's points load, as with a tap.
      Scope: Progress; Body measures (Changes over time).
      Design: not in the mockups; the box keeps its look (`docs/design/README.md`).
      Spec: `specs/079-chart-hover/`.
      Done when: component tests cover a mouse moving between dates, leaving and clicking, and a finger's tap opening
      and closing the box as before; and end-to-end tests see the box follow the mouse and close on leaving, and open by
      touch, on the Measures and Progress pages.

## Sidebar

- [ ] **80. Sidebar stays closed.** On the owner's computer: when they close the sidebar (narrow it to icons), leave
      the app and open it again, it should still be narrow (2026-12-23).
      The app is already meant to do this: `SidebarState` keeps the narrow sidebar in
      `localStorage['workouterr.sidebar']` and reads it on load, and component tests cover both. So start by
      reproducing it on that computer, and note there: the browser, how the app was left (tab closed, browser quit,
      logged out), for how long, the address it was opened at, and whether the key is still stored.
      Suspects, none confirmed: a browser set to clear site data on quit, or a private window; Safari deleting a
      site's storage after 7 days of use without a visit to it; another address (localhost and the server each have
      their own storage).
      Decide first, if the browser loses the stored value, and record in the scope: where the choice is kept
      (recommended: on the account, with this device's copy read first, as the theme does; it reverses the scope's
      "depends on the screen", and one device's choice would then reach the others).
      In portrait nothing changes: the sidebar is a panel over the page and always starts closed.
      Scope: Sidebar navigation in iPad landscape (a computer's wide window gets the same layout).
      Design: no new look.
      Spec: `specs/080-sidebar-state/`.
      Done when: the cause is written in the spec; a test that fails without the fix covers it; an end-to-end test
      closes the sidebar, opens the app again in a new page and finds it closed, and the same after widening it; and
      the owner sees it stay closed on their computer.

## Security headers

- [ ] **81. Permissions-Policy header.** Turn off the browser features the app never uses, so no script in the page
      can ask for them (2026-12-23). In the `header` block of `deploy/Caddyfile`, beside the other security headers and
      with its reason in the comment above:
      `Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=(), usb=()"`
      Extra hardening only: Chromium enforces it; Safari, so the iPad, is expected to ignore it.
      Watch for: only these five. The session screen needs the screen wake lock and the rest timer's sound, so
      `screen-wake-lock` and `autoplay` stay out of the list.
      Record the header in the scope, and add it to the `curl` check in `docs/server-setup.md` (section 13: six lines
      instead of five).
      Scope: Operations → Production hardening.
      Spec: `specs/081-permissions-policy/`.
      Done when: the local stack sends the header on the app's pages and on `/api` responses; in Chromium the console
      shows no warning about it, and a live session still keeps the screen awake and plays the rest sound; and after
      the deploy the `curl` check shows it on the server.
