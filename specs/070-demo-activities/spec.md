---
task: 70
status: approved
---

# 70. Example activities in the demo account

## Why

The week card and the history show rides, runs and walks beside the gym sessions (tasks 64 to 69), but a demo visitor
never sees any of it: a demo starts without activities and can't import them. The demo should show the app as a user
with activities has it.

This replaces a decision of tasks 64 and 66: a demo user has no activities.

## Today

- **A new demo** gets, from `demo-template.json`, two routines, an active plan and 12 finished sessions, 1 to 26 days
  before its creation, at fixed times on the visitor's clock (`DemoAccountBuilder`). Nothing is dated on the creation
  day itself.
- **Its activities**: none. `GET /api/activities` answers an empty list, so the week shows gym sessions only and the
  history has no filter. The archive's endpoints answer a demo 403, and Settings hides the archive's section from it.
- **A stored activity** has a source (`STRAVA_ARCHIVE` or `GARMIN`) and the source's own ID, unique per user and source.
  The history's card names the source: "Imported from the Strava archive" or "From Garmin Connect".
- **Limits**: activities have no request type, as no client creates one. The rules are the archive reader's and the
  table's: a sport of 1 to 64 characters, a source ID of at most 32, a sport type of at most 32, times in whole
  seconds.
- **Expiry**: the daily job deletes an expired demo with everything linked to it; activities cascade from the user.

## Behaviour

- A new demo has 12 activities over the four weeks before its creation, beside its 12 sessions: rides, runs and two
  walks, three activities a week.
- Their names are in the demo's language. Days count back from the creation day, and times are on the visitor's clock,
  like the sessions'. The latest is yesterday's; none is today or later.
- Whatever weekday the demo is created on, last week has days with a session only, with an activity only, with both and
  with neither.
- The history opens on yesterday's session, as today, and now has the filter (All / Sessions / Activities).
- Picking an activity shows its card with every value. Two rides are commutes and have the badge.
- The data export of a demo includes them, like any user's.
- Demos that exist when this is deployed stay without activities; they expire within 24 hours.

### The activities

"Days ago" counts from the creation day. The sport is
written as a Strava archive in the demo's language writes it ("Ride" / "Jazda").

| Days ago | Start | Sport | Name (English)    | Name (Polish)              |   km | Moving  | Elapsed | Gain, m | HR avg / max | kcal | Same day as a session |
| -------: | ----- | ----- | ----------------- | -------------------------- | ---: | ------- | ------- | ------: | ------------ | ---: | --------------------- |
|       27 | 09:30 | Ride  | Hilly ride        | Przejażdżka po pagórkach   | 42.6 | 1:48:20 | 2:01:10 |     410 | 142 / 171    | 1050 |                       |
|       23 | 07:10 | Run   | Easy run          | Spokojny bieg              |  5.2 | 31:30   | 32:10   |      28 | 141 / 156    |  365 |                       |
|       22 | 12:20 | Walk  | Lunchtime walk    | Spacer w południe          |  3.4 | 39:00   | 41:30   |      12 | 98 / 116     |  170 | yes                   |
|       20 | 10:00 | Ride  | Ride by the river | Przejażdżka nad rzeką      | 35.8 | 1:29:50 | 1:42:00 |     165 | 134 / 158    |  830 |                       |
|       16 | 07:05 | Run   | Intervals         | Interwały                  |  6.4 | 35:40   | 38:20   |      34 | 155 / 181    |  455 |                       |
|       15 | 17:20 | Ride  | Ride to the gym   | Rowerem na siłownię        |  5.6 | 17:10   | 19:00   |      22 | 112 / 134    |  125 | yes (commute)         |
|       13 | 09:45 | Ride  | Long ride         | Długa przejażdżka          | 58.3 | 2:28:00 | 2:52:00 |     385 | 138 / 167    | 1390 |                       |
|        9 | 18:30 | Run   | Evening run       | Wieczorny bieg             |  6.1 | 36:00   | 36:40   |      41 | 147 / 164    |  430 |                       |
|        8 | 12:15 | Walk  | Lunchtime walk    | Spacer w południe          |  3.7 | 42:00   | 45:00   |      14 | 101 / 119    |  185 | yes                   |
|        6 | 10:10 | Ride  | Hilly ride        | Przejażdżka po pagórkach   | 44.1 | 1:50:30 | 2:05:00 |     425 | 143 / 173    | 1080 |                       |
|        2 | 07:15 | Run   | Easy run          | Spokojny bieg              |  7.0 | 41:20   | 42:00   |      36 | 144 / 160    |  490 |                       |
|        1 | 17:30 | Ride  | Ride to the gym   | Rowerem na siłownię        |  5.6 | 16:50   | 18:10   |      22 | 114 / 136    |  125 | yes (commute)         |

## Acceptance criteria

**The template**

- **AC-1** Given the template, then every activity is within the limits: a sport type Strava's table knows by a name in
  every language, a name in every language, a positive distance and times, a moving time no longer than the elapsed
  time, and an average heart rate no higher than the maximum. _(API test, no database)_
- **AC-2** Given a template with an activity that breaks one of those rules, or that is on the creation day or later,
  then the template's check fails. _(API test, no database)_
- **AC-3** Given a demo created on any of the seven weekdays, then the Monday-to-Sunday week before it has at least one
  day with only a session, one with only an activity, one with both and one with neither. _(API test, no database)_
- **AC-4** Given the template's sessions and activities, then no activity overlaps a session or another activity, and
  the latest entry is a session. _(API test, no database)_

**A new demo**

- **AC-5** Given a demo created in English or in Polish, when it lists its activities, then it gets the template's, each
  with its name and sport in that language, its sport type and its values. _(API test, both languages)_
- **AC-6** Given a visitor in a time zone far from the server's, then each activity's local date and start time are the
  template's, counted from the creation day on the visitor's clock, and every activity ended before the creation.
  _(API test, no database: zones on both sides of the date line, just after midnight)_
- **AC-7** Given a demo's activity, when its details are asked for, then they have every value, the source, and the
  commute flag as in the template. _(API test)_
- **AC-8** Given two demos, then each gets its own activities, and one's activity ID answers the other 404. _(API test)_
- **AC-9** Given an expired demo with activities, when the job runs, then they are deleted with it, and another demo's
  stay. _(API test)_
- **AC-10** The archive's endpoints still answer a demo 403. _(API test, the existing one kept)_

**Whole flow**

- **AC-11** Given a visitor starts the demo and opens History, then the list has a ride and a run, the filter shows, and
  picking the ride shows its details with no Edit or Delete. _(end-to-end, both iPad projects)_
- **AC-12** The OpenAPI document doesn't change, and every check of both sides passes. _(the checks)_

## Out of scope

- Importing an archive or connecting Garmin in a demo.
- Filling in the demos that already exist.
- An empty current week for a demo created on a Monday: its history ends on Sunday, so the week card opens empty, as it
  does today for the sessions. The previous week is one tap away.
- Any change to the web app. Only its end-to-end test of the demo changes.

## Decisions

- 2026-12-22 (the plan): they come from the demo template, in the demo's language, with days counted back from the
  creation day. API only; existing demos aren't filled in.
- The source ID is `demo-1`, `demo-2`, …, so a row can never be taken for a real Strava activity. It shows only in the
  export.
- 2026-12-22, Q1: they carry `STRAVA_ARCHIVE`, so the card reads as a real user's does, with no change to the contract or
  the web app. Rejected: `GARMIN` (the owner's account only); a new `DEMO` value (more honest, but an app still open from
  before the deploy would refuse it).
- 2026-12-22, Q2: 12 activities: six rides, four runs and two walks, so the walk's icon shows too. Rejected: rides and
  runs only; a hike as well (it needs most of a day, and its weekday can't be chosen).
- 2026-12-22, Q3: 1, 2 and 6 days ago, then every 7 days, so every full week has the same mix whatever weekday the demo
  starts on. Rejected: irregular days, which would leave some weeks without one of the kinds.
- 2026-12-22: the names and numbers in the table are approved as proposed.

## Open questions

None.

## Scope changes

- **Accounts → Demo accounts**: "(exercises, routines, a training plan and a few weeks of session history)" becomes
  "(exercises, routines, a training plan, and a few weeks of sessions and of activities: rides, runs and walks (task
  70))".
- **Strava → Activities in the week** gains: "A demo account has example activities from its template, marked as
  imported from the Strava archive, though it can't import one (task 70, replacing the decision of tasks 64 and 66 that
  a demo has none)."
- **Strava → Activities in the history** needs no edit: it covers every stored activity.

## Plan

A small task (one side, no API or schema change), so the plan is here.

**Approach.** The template gains a list of activities, and `DemoAccountBuilder`, which stays a pure function, turns it
into `Activity` rows as it does the sessions. The alternative, building a small `activities.csv` and running it through
the archive importer, would reuse its checks, but it would also store a "last import" the demo never made, and needs a
file per language.

**Changes**

- `Features/Demo/demo-template.json`: `activities`, the table above, with distances in metres and times in seconds.
- `Features/Demo/DemoTemplate.cs`: a `DemoActivity` record (days ago, start time, sport type, name, values, commute), the
  list in `DemoTemplate`, and the rows in `DemoAccount`. The file is parsed strictly, so a missing field fails.
- `Features/Demo/DemoAccountBuilder.cs`: `BuildActivities`, which throws on a broken rule as the sessions' part does.
  The day and time conversion is shared with the sessions. The sport's name comes from Strava's sport table by type and
  language, so the template can't misspell it.
- `Features/Activities/StravaSportTypes.cs`: the lookup the other way, from a type to its name in a language.
- `Features/Demo/DemoAccountService.cs`: stores the activities in the same transaction.
- Comments that say a demo has no activities (`ActivityEndpoints.cs`), the notes in `Features/Demo/CLAUDE.md` and
  `Features/Activities/CLAUDE.md`, and `project-scope.md`.

**Tests**

| Criterion           | Where                                                                                          |
| ------------------- | ---------------------------------------------------------------------------------------------- |
| AC-1, AC-2          | `DemoTemplateTests`: the file's check covers activities; new broken templates                  |
| AC-3, AC-4, AC-6    | `DemoTemplateTests`: new tests over seven creation days, and over time zones                   |
| AC-5, AC-7, AC-8    | `DemoAccountTests`: the two visitors' test gains the activities; a new test for the details    |
| AC-5                | `ActivityEndpointTests`: "List_ForADemoUser_IsEmpty" goes, as its rule does                    |
| AC-9                | `ExpiredDemoUsersJobTests`: the row count includes activities, and the demo is seen to have some |
| AC-10               | `StravaArchiveImportTests`: unchanged                                                          |
| AC-11               | `web/e2e/demo.spec.ts`: a new test                                                             |
| AC-12               | `OpenApiDocumentTests`, and the checks of both sides                                           |

**Order of work**

1. The template and the builder: AC-1 to AC-4 and AC-6 seen failing, then the records, the JSON and `BuildActivities`.
2. Storing them: AC-5 and AC-7 to AC-9, then `DemoAccountService`; the old "is empty" test goes.
3. The end-to-end test, AC-11.
4. The scope, the notes and the comments; then every check.

**Deploy and risks.** Nothing to migrate or configure. Each demo stores 12 more rows, few beside its sets. The template
is read at the first demo after a start, so a broken file would fail there, but its test fails first. The live session
screen isn't touched, so no iPad checklist run is due.
