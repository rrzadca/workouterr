# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 137). Later milestones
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

Tasks 1–79, 81–114 and 120–130 (Milestones 0 to 3, Removing registration, Start page, Strava activities, Body measures, Measures
page, Progress charts, Chart improvements, FTP, Chart details on hover, Security headers, Measures chart periods, FTP
with weight, FTP chart in W/kg, Smoothed chart lines, Strava recording app, Yearly ride distances, Latest card: FTP, weight and
BMI, Footer, Top bar, Fitness, fatigue and form, Year on the Progress charts, Trends on the charts, Chart
defaults, All on the measures chart, All on the fitness chart, Top bar and footer always on screen, Lower buttons,
Year summary, Steps of activities on foot, Gym trainings stored once, Fitness chart without fatigue, Volume chart in kilograms,
Measures chart without its button, BMI ranges in a dialog, Total on the bike distances chart, Weight and
measures on separate charts, Total in the middle of the bike distances chart, Colours of the measures and bike
distances charts, Earlier years on the start page, Weights from Garmin, Progression, Routine changes from a session, History by week,
Next training details, Link to Strava, Activity recordings, Training volume chart, and Trend and filter on the
sessions volume chart) are in `docs/history/completed-tasks.md`; task 80 was removed, and so were tasks 115–119, the Garmin watch app (2026-12-30:
the owner won't use it). When every task of a milestone is ticked, move the milestone there.

New tasks go below, under the milestone they build.

## Delete an activity

Asked for by the owner on 2027-01-02: an activity from the Strava archive or Garmin can be deleted by itself, as a session can.

- [ ] **131. Delete an activity.** An activity's details, on the start page and in History, get a Delete button with a
      confirmation, like a session's. It deletes the activity with its recording, and it stays deleted: neither the next Garmin
      sync nor a newer Strava archive brings it back. The week, the history, the "This year" card and the distance and fitness
      charts follow. Only Workouterr's copy goes: nothing is deleted on Strava or in Garmin Connect, and the confirmation says so.
      Decide in the spec: how a deleted activity is remembered (recommended: a small table with its source, its ID there and its
      start, and none of its values, rather than a hidden activity that every query must leave out); whether its copy from the other
      source stays out too (recommended: yes, by the 60 seconds' rule of today); whether it can be restored (recommended: no,
      as with a session); what "Delete imported activities" and `garmin disconnect --delete-activities` do with what is remembered
      (recommended: forget that source's, so a new import starts afresh); and whether a demo user can delete (recommended: yes,
      as with sessions).
      Watch for: a sync, an import or a recording's download running during the delete; the archive's counts (new, updated,
      removed), where a deleted activity is none of them; the earlier recordings, which must not count or ask for a deleted one; the
      oldest activity, which sets the charts' first year and the last week of the history; an activity deleted already in
      another tab; another user's activity; the account's deletion, which takes what is remembered too; and the privacy
      policy, if remembering needs a word there.
      Scope: Session tracking (the details dialog, Session history), Strava → Activities in the history, Archive import, Garmin →
      Sync, Earlier recordings. Updated by this task, as an activity's details are read only today.
      Design: `docs/design/README.md` (History, Start page); not in the mockups: built from the session's Delete and its confirmation.
      Spec: `specs/131-delete-activity/`.
      Done when: API tests cover the delete with its recording, another user's and a missing activity, a Garmin sync and an archive
      import that don't bring it back, and the same activity from the other source; component tests cover the button, the
      confirmation, a cancel and a failed delete; and an end-to-end test deletes an imported activity in History, imports the same
      archive again and doesn't see it.

## Routines not sent to Strava

Asked for by the owner on 2027-01-02: sessions of some routines, such as the ones for testing, shouldn't reach Strava.

- [ ] **132. "Do not send to Strava" on a routine.** The routine editor gets a "Do not send to Strava" checkbox, unmarked by
      default and on every routine there is. A finished session of a marked routine isn't uploaded; everything else about it stays
      the same: the history, the charts, the records and the progression. The card's auto-upload switch still turns off all uploads.
      Decide in the spec: when the mark counts (recommended: as it is when the session is finished, like the auto-upload switch;
      changing it later neither sends past sessions nor takes any back, and an upload already waiting still goes); who sees
      the checkbox (recommended: only a user with Strava connected, while a mark set earlier stays stored); and whether the routines'
      list shows the mark (recommended: no, only the editor).
      Watch for: an old client or an open tab that saves a routine without the new field, which must keep the mark, not clear it;
      a first save of a session already finished, which queues an upload too; a routine edited or archived during its
      session; the card's last upload, which stays the last one sent; the data export, whose routines get the field; and the
      migration, with false for the routines there are.
      Scope: Routines, Strava → Upload. Updated by this task.
      Design: `docs/design/README.md`, `docs/design/screens/RoutinesScreen.jsx`; the checkbox isn't in the mockups.
      Spec: `specs/132-routine-not-sent-to-strava/`.
      Done when: API tests cover a marked and an unmarked routine's finished session, a first save of a finished one, a mark changed
      after the finish, and a routine saved without the field keeping its mark; component tests cover the checkbox, unmarked on a
      new routine, saved and read back, and hidden without Strava; and the owner finishes a session of a marked routine and doesn't
      see it on Strava.

## Colours of the marked days

Asked for by the owner on 2027-01-02: tell a day with a session from one with only activities at a glance.

- [ ] **133. Colours of the marked days.** In a week, a day with a finished session is marked in the yellow of the "Start session"
      button (`--highlight`, its tick in `--text-on-amber`), and a day with only activities in the colour a session's day has today
      (`--accent`, its tick in `--text-on-accent`), in place of the soft one. A day with both is yellow. A day without a mark
      stays as it is, and so do the tick and the words for screen readers. The start page's week card and the
      history's weeks change together, as they share the week's row.
      Watch for: both themes; and today's outline, in the accent colour, which must still show around a yellow and an
      accent circle.
      Scope: Session tracking (the week card's marks). Updated by this task, as it names today's colours.
      Design: `docs/design/README.md`, `docs/design/tokens.css`; the marks aren't in the mockups.
      Spec: `specs/133-marked-day-colours/`. Small: one side, no API change.
      Done when: component tests cover the colours of a day with a session, with only activities, with both and with neither; and
      the start page and the history are checked in both themes, on today and on another day.

## Expandable settings cards

Asked for by the owner on 2027-01-02: a shorter settings page, where each card opens when it is needed.

- [ ] **134. Expandable settings cards.** Every card in Settings can be expanded and collapsed, except "Delete account", which stays as
      it is. Preferences is expanded at first and the others are collapsed. The password, Strava and export cards work this way
      already, so this changes three: Preferences (expandable, open), Body details and Garmin (expandable, collapsed), with
      `rad-card`'s own `expandable`.
      Decide in the spec: how a collapsed Garmin card shows that its key must be replaced or a sync failed, as it is always open today
      for that reason (recommended: it opens by itself then, and the Strava card too when it must be reconnected or has just come
      back from Strava's page); where the links to Settings for a missing height or heart rate lead, from the BMI and the fitness
      chart (recommended: to Body details, opened); and whether the page remembers what was open (recommended: no, each visit
      starts the same).
      Watch for: a card that opened by itself, which the user can still collapse; what is typed in a card, kept when it is collapsed; demo
      accounts, without the password and delete cards; and the end-to-end tests that use the fields of a card now collapsed.
      Scope: Accounts → Body details, Garmin → Garmin card, Strava → Connection, Non-functional requirements (the settings page). Updated by this
      task.
      Design: `docs/design/README.md`, `docs/design/screens/SettingsScreen.jsx`; the mockup's cards don't expand.
      Spec: `specs/134-expandable-settings-cards/`. Small: one side, no API change.
      Done when: component tests cover each card's first state, Delete account without the button, and the cards that open by
      themselves; and an end-to-end test opens Settings, sees only Preferences open, expands Body details and saves a height.

## Expandable activity charts with averages

Asked for by the owner on 2027-01-02: less to scroll under a map, and each chart's average at a glance.

- [ ] **135. Expandable activity charts with averages.** In an activity's details, each chart of its recording (heart rate, power,
      cadence, speed or pace) can be collapsed to its header and expanded again. With a map only the first chart there is starts
      expanded; without one all do. Right after its name, each chart has its average, collapsed or not: "Heart rate: avg 140 bpm",
      in the units of its readings and in the app's language.
      Decide in the spec: where the averages are worked out (recommended: the API, from every stored sample, in new optional fields of
      the recording, as the browser has only thinned out points); whether zeros count (recommended: in the power, as coasting is
      part of a ride, but not in the cadence, as Garmin does); how the average speed and pace are made (recommended: the
      activity's distance over its moving time, so they agree with the values above the charts; never the mean of the
      paces, which standing still makes endless); which heart rate is shown when the details have one from the source
      (recommended: that one, so two different averages are never on screen, else the recording's); and what a collapsed
      chart's header shows at the marked moment (recommended: its reading, as when expanded).
      Watch for: the name, the average and the reading on one line on a phone, where the header mustn't change its height as the mark
      comes and goes; samples that aren't a second apart, and pauses; a chart expanded later, drawn at its full width and lined
      up with the others, with the mark already there; the place kept while the recording loads, when it isn't known yet whether there is a
      map; a map that fails to load, which changes nothing; the steps of both legs on foot; an old API without the averages, where the
      header has only the name; and the screen readers' sentences, which stay for a collapsed chart.
      Scope: Strava → Activities in the history (the charts), Garmin → Recording. Updated by this task.
      Design: `docs/design/README.md` (the charts of a recording); not in the mockups.
      Spec: `specs/135-expandable-activity-charts/`.
      Done when: domain cases cover the averages with zeros, missing values, pauses and uneven samples; API tests cover the new fields and
      a recording without a value; component tests cover the charts open at first with and without a map, without a heart rate,
      collapsing and expanding, and the header's average in each unit and both languages; and an end-to-end test opens an activity
      with a map, sees one chart open, expands another and marks a moment in both.

## Average line on the activity charts

Asked for by the owner on 2027-01-02: see on the chart itself where the values are above or below the average.

- [ ] **136. Average line on the activity charts.** Each chart of an activity's recording gets a horizontal line at its average, dashed
      and grey, the same average as in its header (task 135, which comes first). A "Show average value" toggle, on by default, is in
      the chart's header line, on the right, and shows or hides the line.
      Decide in the spec: where the marked moment's reading goes, as it is on the right of the header today (recommended: left of the
      toggle, and on a phone on a line of its own whose place is always kept, so nothing moves as the mark comes and goes);
      whether a toggle is for its own chart or for all (recommended: its own, as it is in each header); whether the choice is
      remembered (recommended: no, each opened activity starts with the lines on); whether the average in the header stays
      with the toggle off (recommended: yes, it is only for the line); and whether a collapsed chart shows its toggle
      (recommended: no, as there is no line to hide).
      Watch for: a toggle tall enough for a finger in a header of 24 px today, and the place kept while the recording loads, which follows
      the header's height; a header with the name, the average, the reading, the toggle and the chevron on a phone and in Polish; the
      grey against the grid's lines and the marked moment's line in both themes; dashes, which mean a trend on every other chart;
      the pace's axis, with faster at the top; an average outside the axis, which must not draw over the edge; a chart without
      an average (an old API), with neither line nor toggle; and the toggle's name for screen readers, which says which chart it is for.
      Scope: Strava → Activities in the history (the charts). Updated by this task.
      Design: `docs/design/README.md` (the charts of a recording), `docs/design/tokens.css`; not in the mockups.
      Spec: `specs/136-activity-average-line/`. Small: one side, no API change (task 135 brings the averages).
      Done when: component tests cover the line's height, dashes and colour, a pace's line, the toggle on at first, off and on again for
      its own chart alone, and a chart without an average; and an end-to-end test opens an activity with a recording, hides one
      chart's line and still reads a marked moment, on an iPad and on a phone.
