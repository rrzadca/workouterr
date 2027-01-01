# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 129). Later milestones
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

Tasks 1–79, 81–114 and 120–122 (Milestones 0 to 3, Removing registration, Start page, Strava activities, Body measures, Measures
page, Progress charts, Chart improvements, FTP, Chart details on hover, Security headers, Measures chart periods, FTP
with weight, FTP chart in W/kg, Smoothed chart lines, Strava recording app, Yearly ride distances, Latest card: FTP, weight and
BMI, Footer, Top bar, Fitness, fatigue and form, Year on the Progress charts, Trends on the charts, Chart
defaults, All on the measures chart, All on the fitness chart, Top bar and footer always on screen, Lower buttons,
Year summary, Steps of activities on foot, Gym trainings stored once, Fitness chart without fatigue, Volume chart in kilograms,
Measures chart without its button, BMI ranges in a dialog, Total on the bike distances chart, Weight and
measures on separate charts, Total in the middle of the bike distances chart, Colours of the measures and bike
distances charts, Earlier years on the start page, Weights from Garmin, Progression, Routine changes from a session, History by week, and
Next training details) are in `docs/history/completed-tasks.md`; task 80 was removed, and so were tasks 115–119, the Garmin watch app (2026-12-30:
the owner won't use it). When every task of a milestone is ticked, move the milestone there.

New tasks go below, under the milestone they build.

## Link to Strava

Asked for by the owner on 2027-01-01: the activities from before Garmin can't get a recording, so their details link to
Strava, which has the map and the charts. Done before task 123, though its number is higher.

- [ ] **128. View on Strava.** The details dialog of every activity whose Strava ID the app knows gets a "View on Strava" link
      to `https://www.strava.com/activities/<id>`, beside its source. That is every activity of the imported archive, as the ID
      is stored already (`source_id`): no new import, and no call to Strava's API. `GET /api/activities/{id}` gets one optional
      field for it.
      Decide in the spec: what the field holds (recommended: the Strava ID, null when there is none, and the web app builds the
      address, as the Strava card does); and Garmin's activities that are on Strava too (recommended: not in this task: the
      import skips them without keeping their Strava ID, so they need a new column and another import of the archive).
      Watch for: the demo's activities, marked as from the archive with made-up IDs (`demo-1`), which get no link; the link
      opening in a new tab, and saying so to screen readers; an activity deleted on Strava, which the app can't know; an answer
      without the field, from an older API; and a touch target of 44 px.
      Scope: Strava → Activities in the history. Updated by this task.
      Spec: `specs/128-view-on-strava/`.
      Done when: API tests cover an archive activity, a Garmin one and a demo's; component tests cover the details with the link
      and without; and the owner has opened an activity from before Garmin on Strava from the iPad.

## Activity recordings

Asked for by the owner on 2027-01-01: an activity's details show its track on a map, and charts of its heart rate, power,
cadence and speed.

Checked on 2027-01-01, in Garmin's official Python client and its OpenAPI document (a copy kept in a third-party PHP client):
the Personal API has no endpoint for samples or the track, but `GET /download-service/files/activity/{id}` gives the original
file in a ZIP. For a device's recording that is a FIT file, which holds both. It was not tried with the owner's key. Garmin's
`Garmin.FIT.Sdk` on NuGet reads FIT files. Strava's API stays ruled out (its policy forbids storing its data), and its
`activities.csv` has no samples.

- [ ] **123. Recordings from Garmin.** The API downloads the original file of each stored Garmin activity, once, and keeps its
      samples: time, position, heart rate, power, cadence and speed. Nothing shows yet. The Garmin activities already stored get
      theirs too. `GET /api/activities/{id}/recording` answers them, thinned out for the screen.
      First, with the owner's key, before the spec is approved: download an outdoor ride (Edge, with power), a walk (watch) and a
      MyWhoosh ride, and note what each file holds, its size and how often it has a sample.
      Decide in the spec: how the samples are stored (recommended: a table of its own, one row per activity with an array per
      value, so the lists never read them); whether the file is kept (recommended: no, only the samples); how many points the
      answer has (recommended: about 1,000, averaged, with gaps kept); whether the data export has the samples (recommended: yes,
      as it promises all data); and the SDK or a reader of our own (recommended: the SDK, once the owner has read and accepted
      its licence).
      Watch for: a failed or unreadable file never failing the sync, nor being asked for again every 10 minutes for ever;
      Garmin's throttling, whose limits aren't published, so a few files per round; one file in memory at a time (the server has
      1 GB); a ZIP without a FIT file, or too large unpacked; an activity typed in by hand, with no file; missing and invalid
      values; pauses; positions never in the logs; and the recording going with its activity and account.
      Scope: Garmin (Kept per activity: positions, power and cadence are no longer left out); Accounts → Export;
      Non-functional requirements → Privacy. Updated by this task.
      Spec: `specs/123-activity-recordings/`.
      Done when: unit tests read a small sample file without the owner's positions; API tests against the fake Garmin cover a new
      activity, one stored before, no file, a broken file, throttling, another user's activity (404) and a deleted one; and in
      production a new ride has its recording after a sync.

- [ ] **124. Heart rate chart in the activity's details.** Under the values, the dialog draws the heart rate over the activity's
      time, with the value at the point touched or hovered. An activity without a recording looks as it does today.
      Depends on task 123.
      Decide in the spec: time or distance along the bottom (recommended: elapsed time, as indoor activities have it too); the
      dialog's width (recommended: wider for an activity with a recording); and what is shared with the existing charts
      (recommended: ECharts and the looks, in a component of its own, as `LinesChart` and `ChartCard` are built on calendar
      dates).
      Watch for: the values showing at once while the recording loads; a failed recording with its own "Try again"; pauses drawn
      as gaps; ECharts staying out of the first load; a text for screen readers; scrolling the dialog with a finger that starts
      on the chart; both themes, and a phone.
      Scope: Strava → Activities in the history; Garmin. Updated by this task.
      Design: not in the mockups; `docs/design/screens/ProgressScreen.jsx` for the look of a chart.
      Spec: `specs/124-activity-heart-rate-chart/`.
      Done when: component tests cover an activity with a recording, one without, one without heart rate and a failed load; and an
      end-to-end test opens an activity and reads a value from the chart.

- [ ] **125. Power, cadence and speed charts.** The three join the heart rate, each only when the activity recorded it, with one
      marked moment across all of them.
      Depends on task 124.
      Decide in the spec: one chart or several (recommended: one low chart per value, one under another on the same time axis, as
      four units on one drawing can't be read); speed or pace on foot (recommended: pace for runs, km/h for the rest); smoothing
      of power (recommended: the thinned averages only); and zeros while coasting (recommended: kept, as Garmin does).
      Watch for: the cadence of runs and walks, which FIT files count for one leg; a GPS pace that jumps when standing still;
      the colours staying apart in both themes; and four charts scrolling well on the iPad.
      Scope: Strava → Activities in the history; Garmin. Updated by this task.
      Spec: `specs/125-activity-power-cadence-speed/`.
      Done when: component tests cover a ride with all four, a walk without power and the shared moment; unit tests cover the
      units; and the owner has compared one ride with Garmin Connect.

- [ ] **126. Map of the track.** The details show the activity's track on a map, with its start and finish. An activity without
      positions has no map.
      Depends on task 123; the marked moment of the charts on the map needs task 125.
      Decide in the spec: the map (recommended: Leaflet, about 43 KB compressed, with OpenStreetMap's own tiles; the other way is
      MapLibre with OpenFreeMap, about 415 KB, which has a dark style); the dark theme (recommended: the tiles darkened with a CSS
      filter); moving the map (recommended: still until tapped, so a finger scrolls the dialog); whether the charts' marked moment
      shows on the track (recommended: yes); and virtual rides, whose positions may be of a made-up place (recommended: no map).
      Watch for: the CSP, which blocks every other host today: `img-src` needs `https://tile.openstreetmap.org` and `data:`
      (Leaflet's empty image), for the map only; OpenStreetMap's tile policy: it requires a `Referer`, which our
      `Referrer-Policy: same-origin` leaves out, so the tile layer sets `referrerPolicy` itself and sends the origin only; the
      attribution always visible; no loading ahead; no promise of availability, so the track still shows without tiles; tests
      never asking the real server; and OpenStreetMap learning the viewer's IP address and the area looked at.
      Scope: Strava → Activities in the history; Non-functional requirements → Privacy. Updated by this task.
      Spec: `specs/126-activity-map/`.
      Done when: component tests cover a track, no positions and a virtual ride; an end-to-end test, with the tiles faked and the
      production CSP, draws the track; and the owner has seen it on the iPad in production.

- [ ] **127. Recordings of earlier activities.** The activities from the Strava archive that Garmin also has get their recording
      from Garmin, matched by their start (within 60 seconds, the rule for one activity in two sources). The owner starts it once,
      with a CLI command.
      Depends on task 123; worth doing once the charts and the map have shown their value.
      Decide in the spec: how far back (recommended: all Garmin has; on 2026-12-22 its list went back to April 2024); and older
      activities (recommended: left out; the files in Strava's whole archive, 449 MB, would be a task of their own).
      Watch for: hundreds of downloads against unpublished limits: slowly, resumable, and never in the way of the normal sync; two
      candidates for one start; the next archive import keeping the recordings; and the space on the server's 20 GB disk.
      Scope: Garmin; Strava → Archive import. Updated by this task.
      Spec: `specs/127-earlier-recordings/`.
      Done when: API tests cover a match, no match, a stopped run that goes on and a later import; and in production a ride from
      2025 shows its map and charts.
