# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 108). Later milestones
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

Tasks 1–79 and 81–101 (Milestones 0 to 3, Removing registration, Start page, Strava activities, Body measures, Measures
page, Progress charts, Chart improvements, FTP, Chart details on hover, Security headers, Measures chart periods, FTP
with weight, FTP chart in W/kg, Smoothed chart lines, Strava recording app, Yearly ride distances, Latest card: FTP, weight and
BMI, Footer, Top bar, Fitness, fatigue and form, Year on the Progress charts, Trends on the charts, Chart
defaults, All on the measures chart, All on the fitness chart, Top bar and footer always on screen, Lower buttons,
Year summary, Steps of activities on foot, and Gym trainings stored once) are in `docs/history/completed-tasks.md`;
task 80 was removed. When every task of a milestone is ticked, move the milestone there.

New tasks go below, under the milestone they build.

## Fitness chart without fatigue

- [ ] **102. No fatigue on the fitness chart.** The first chart on the Progress page loses its fatigue line, which over a
      long period hides the fitness, and keeps the lines of fitness and form. Fatigue also leaves the legend, the box and
      the screen readers' table. Form is still fitness minus fatigue, so the rule in `FitnessRules` and its cases don't
      change, and the API still sends `fatigue`, for tabs left open: the web app alone changes.
      Decide in the spec: the card's new title (recommended: "Fitness and form", "Kondycja i forma" in Polish); whether
      the card says what form is, as the number it is worked out from is no longer shown (recommended: yes, a few words
      in the subtitle); whether the two lines keep their colours and strokes (recommended: yes); and whether the privacy
      policy and the terms still name fatigue (recommended: yes, as it is still worked out, so the texts keep their date
      and nobody has to accept them again).
      Watch for: the hint in Settings' "Body details", which names fatigue too; the axis, which now fits two lines; and
      the tests that find the card by its title or count its lines, in `progress.spec.ts` of both the app and `e2e/`.
      Scope: Progress (Fitness, fatigue and form). Updated by this task.
      Design: not in the mockups; built from the existing chart (`docs/design/README.md`).
      Spec: `specs/102-no-fatigue-line/`.
      Done when: component tests cover the legend, the box and the table with fitness and form alone, for an answer that
      still has the fatigue; the domain cases and the contract are unchanged; and the end-to-end tests pass, in both
      themes and languages, on an iPad-sized and a phone-sized viewport.

## Volume chart in kilograms

- [ ] **103. Volume in kg on the volume chart.** The lines of the volume chart on the Progress page show each day's volume in
      kg (Σ weight × reps of the logged sets, as now) instead of the change in percent. For each exercise the box gives
      what was lifted as weight × reps × sets ("60 kg × 10 reps × 3 sets", today "60 kg × 3 sets"), the day's volume, and
      the change in percent since the line's first point, which stays. The screen readers' table has the same.
      The API already sends `volume` and `changePercent`; the reps are new: an optional field (`api-change` skill), worked
      out in `VolumeChartRules`, cases first (`domain-rule` skill). Existing fields stay, for tabs left open.
      Decide in the spec: what the box says when the sets of the heaviest weight had different reps (recommended: list
      them in the order done, "60 kg × 10, 8, 6 reps", so the API sends the reps of each of those sets); whether lighter
      sets are named (recommended: no, though the volume counts them, so it can be more than the numbers beside it);
      whether the axis starts at 0 (recommended: yes, as on the distance charts); and how the volume is rounded in the
      box (recommended: whole kg, the API's value staying exact).
      Watch for: exercises of very different volumes now share one axis in kg, so the lines of the light ones lie low and
      look flat, which the percentages avoided: accept it in the spec or choose another way; the longer rows of the box,
      which must stay inside the drawing on a phone with every line shown (`expectBoxInsideCard`); `changeScale`, which the
      Measures chart still uses, so the volume gets a scale of its own; the card's subtitle, which speaks of the change
      since the first day; and `e2e/demo.spec.ts`, which looks for "kg × 3 sets" in both languages.
      Scope: Progress (Volume chart). Updated by this task.
      Design: not in the mockups; built from the existing chart (`docs/design/README.md`).
      Spec: `specs/103-volume-in-kg/`.
      Done when: the domain cases cover equal and different reps, a lighter set beside the heaviest, a set of 0 reps and
      two sessions on one date; an API test covers the new field; component tests cover the axis in kg, the box and the
      table with what was lifted, the volume and the change, and an answer without the new field; and the end-to-end tests
      pass, in both themes and languages, on an iPad-sized and a phone-sized viewport.

## Measures chart without its button

- [ ] **104. No "Last added measures" button.** The header of "Changes over time" on the Measures page loses the button "Last
      added measures" ("Ostatnio dodane pomiary"), and keeps the title and the switch of periods. The lists of the last
      added weights and FTP results stay, opened from their tiles. The web app alone changes: the API still sends the
      last measures entries and deletes one, for tabs left open.
      Decide in the spec: how a mistyped measures entry is corrected, as the button is the only way to the list where one
      is deleted (recommended: by adding the right values on the same date, as the entry added later already wins, measure
      by measure; accepted that an entry on a wrong date, or a measure that shouldn't be there, then stays. The other way
      is to open the list from another place); and, with that, whether the measures' list and their delete leave the web
      app's code (recommended: yes, as nothing opens them).
      Watch for: `EntriesDialog` and `DeleteEntryDialog`, shared with the weights and the FTP; the focus after the list
      closes (`focusEntriesButton`); the `chartAction` slot of the shared `ChartCard`, which no other chart uses; the
      text `measures.body.recent` in both languages; and `e2e/measures.spec.ts`, which opens the list, deletes from it
      and checks the button's place in the header.
      Scope: Body measures (One card, Changes over time). Updated by this task.
      Design: not in the mockups; built from the existing chart (`docs/design/README.md`).
      Spec: `specs/104-no-last-measures-button/`.
      Done when: component tests cover the header without the button, with and without measures entries; the lists of
      weights and FTP results still open, delete and give the focus back; the contract is unchanged; and the end-to-end
      tests pass, in both themes and languages, on an iPad-sized and a phone-sized viewport.

## BMI ranges in a dialog

- [ ] **105. BMI tile opens its ranges.** With a value, the BMI's tile on the "Latest" card is a button like the weight's and
      the FTP's, the same component (`LatestTileButton`). A tap opens a dialog with the user's BMI, the four ranges
      (underweight, normal weight, overweight, obesity), each with its numbers and a short description, the user's own
      one marked, and how many kilograms to lose or gain to be in the normal range. In the normal range it says so
      instead. Without a height the tile still leads to Settings.
      The kilograms are new: worked out in the API from exact decimals, never stored, in `BmiRules`, cases first
      (`domain-rule` skill), and sent as optional fields (`api-change` skill). The browser doesn't compute weights.
      Decide in the spec: which weight counts as normal (recommended: one whose BMI, rounded as on the tile, is 18.5 to
      24.9, so the dialog and the tile never disagree; the weights to one decimal, rounded into the range); whether the
      dialog also names the normal weights for the user's height, "58.8–79.4 kg" at 178.5 cm (recommended: yes, in the
      normal range too); what the tile does with a height but no weight (recommended: nothing, as now, with its hint);
      the descriptions, in both languages (recommended: one neutral sentence each, no medical advice, and a note that
      the ranges are for adults and a BMI can't tell muscle from fat); and how the user's range is marked (recommended:
      the accent and words, not colour alone, and no red or green, as the tile is neutral).
      Watch for: `LatestTileButton`'s `detail`, in the number font and on one line, while the BMI's is words ("Normal
      weight"); `LatestTile` and `entryKindOf`, which take every tile for a list of entries, which the BMI doesn't have;
      the focus after the dialog closes (`focusTile`), as Safari doesn't focus a tapped button; the ranges' limits, now
      in `BmiRules` and in the dialog's texts, which must say the same; an API without the new fields, whose dialog has
      the ranges alone; a past week's average, when this week has no weight; and the tests that expect a BMI tile that
      can't be tapped (`bmi-tile.spec.ts`, `latest-card.spec.ts`, `e2e/measures.spec.ts`).
      Scope: Body measures (BMI, One card). Updated by this task: the BMI's tile no longer "does nothing else".
      Design: not in the mockups; built from the existing tiles and dialogs (`docs/design/README.md`).
      Spec: `specs/105-bmi-ranges-dialog/`.
      Done when: the domain cases cover each range, both edges of the normal one, a weight just outside each and no
      height or weight, against hand-computed kilograms; an API test covers the new fields; component tests cover the
      tile as a button, the link without a height, the dialog in each range (to gain, to lose, neither), the marked
      range, an answer without the new fields and the focus on closing; and the end-to-end tests pass, in both themes
      and languages, on an iPad-sized and a phone-sized viewport.

## Total on the bike distances chart

- [ ] **106. Total distance on "Bike distances".** At the top of the "Bike distances" card on the Progress page stands the
      distance of all rides together in the period or year shown ("1,234.5 km"), the same six kinds as the "All rides"
      bars. It follows the switch of periods and the select of a year.
      The total is new: added up in `DistanceChartRules` from exact metres and rounded once, as every distance is, cases
      first (`domain-rule` skill), and sent as an optional field (`api-change` skill). The browser doesn't add up the
      bars, whose rounding would show.
      Decide in the spec: which days count (recommended: the weeks or months of the bars, the first one whole, so the
      total and the bars never disagree, though 1 year can then hold a few weeks more than a year); where it stands
      and how it looks (recommended: under the title, above the drawing, a large number with a short label, "All
      rides"); whether thousands are separated (recommended: yes, as on the "This year" card); what a year without a ride
      says (recommended: no total, as the card already says "Nothing in 2024."); and whether "Walking and running
      distances" gets one too (recommended: no, as it has no total of its sports).
      Watch for: the old total, which must stay with the old bars while another period loads (`lastAnswerOf`); the shared
      `ChartCard`, which has no place for it yet and must look the same on the other charts; the header on a phone, where
      the switch and the select already move under the title; screen readers, which need the total with its label; and a
      picked year, whose total must equal its bar on "Bike distance by year" and, for the current one, the rides on the
      "This year" card.
      Scope: Progress (Distance charts). Updated by this task.
      Design: not in the mockups; built from the existing chart (`docs/design/README.md`).
      Spec: `specs/106-bike-distance-total/`.
      Done when: the domain cases cover weeks, months and a picked year, a first month taken whole, a total that differs
      from the sum of the rounded bars, a distance under 0.1 km and no ride in the days shown; an API test covers the new
      field, null on foot; component tests cover the total in both languages, its change with the period and the year, the
      chart on foot without it, a year without a ride and an answer without the new field; and the end-to-end tests pass,
      in both themes and languages, on an iPad-sized and a phone-sized viewport.

## Weight and measures on separate charts

- [ ] **107. Weight and measures apart.** "Changes over time" on the Measures page becomes two charts, each a card of its
      own: one with the weight's line alone, one with the four measures (chest, arm, waist, leg). Only the weight's has a
      trend. The points stay as they are: the week's average for the weight, each date taken for a measure.
      The web app alone changes: `GET /api/body/chart` already sends every line with its values and changes, and
      the weight's trend with both.
      Decide in the spec: whether the weight is drawn in kg (recommended: yes, as it was in % only to share an axis with
      centimetres; the box can keep the change in %) and the measures stay in % (recommended: yes, as an arm and a chest
      are too far apart in cm for one axis to show their changes); the least the kg axis covers, so a change of 0.2 kg
      isn't a cliff; the titles, in both languages (recommended: "Weight over time" and "Measures over time"); their
      place (recommended: the weight, the measures, then the FTP, each over the whole width); whether each has its own
      period (recommended: yes, as every other chart, both opening on 3 months); and what a card says without any entry
      of its kind (recommended: each its own sentence, the card staying there).
      Watch for: the one request both cards now read, which with two periods becomes two, both made again after every
      add or delete; `lastChart`, the old lines kept while another period loads, now for each card; one card failing
      and trying again without the other; `hasEntries`, true with a weight alone, which each card now needs for its
      own kind; the trend's height, `changePercent` today and the value on an axis in kg; the legend of a single line;
      and task 104, which takes the button "Last added measures" away (if it isn't built first, the button goes to the
      measures' card).
      Scope: Body measures (One card, Changes over time, FTP chart), Progress (Trend). Updated by this task.
      Design: not in the mockups; built from the existing charts (`docs/design/README.md`).
      Spec: `specs/107-separate-weight-chart/`.
      Done when: component tests cover each chart's lines, legend and box, the trend on the weight's alone and its
      sentence in kg, each period changed without the other, one card failing alone, only weights, only measures and no
      entries; the contract is unchanged; and the end-to-end tests pass, in both themes and languages, on an iPad-sized
      and a phone-sized viewport.
