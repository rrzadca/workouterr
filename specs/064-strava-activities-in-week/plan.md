---
spec: spec.md
status: approved
---

# Plan: 64. Strava activities in the week

## Approach

A small read endpoint, and a week card that merges two lists into one.

1. **`GET /api/activities?from=&to=` (`ListActivities`)** filters on the stored local start, in SQL.
   - Unlike the sessions' range (a UTC query a day wider on each side, then local dates worked out in C#), the local
     start is already a column, indexed with the user. The query is
     `LocalStartedAt >= from 00:00 && LocalStartedAt <= to 23:59:59.9999999`. The upper bound is the day's last moment
     rather than "before the next day", because adding a day to `9999-12-31` throws.
   - Both dates are non-nullable `DateOnly` parameters, so ASP.NET Core itself refuses a missing or malformed one with
     a 400. The handler only checks `from > to`, as `ListSessions` does.
   - It is mapped outside the `strava-archive` group, so that group's demo filter (403) doesn't apply. A demo has no
     activities and gets `[]`.
2. **A summary type of its own, `ActivitySummaryResponse`**, not the export's `ActivityResponse`: ID, name, sport, sport
   type, UTC start, `localDate` (`DateOnly`), distance and moving time.
   - `ActivityResponse.LocalStartedAt` is a time with no offset ("2026-12-19T10:02:03"), but the document calls it
     `date-time`, and the generated zod schema wants an offset. Checked with the installed zod: it rejects that value.
     Every week with an activity would fail to parse, and the card, which hides a failure, would just look empty. A
     `date` field ("2026-12-19") has a matching schema.
   - It also keeps heart rate and calories out of an answer that doesn't show them, as `SessionSummaryResponse` does
     for sessions. More fields can be added later.
3. **`WeekNavigation` holds two `httpResource`s** on the same `monday` signal. A move changes both requests at once and
   cancels both old ones. `loading` is true while either loads; `sessions` and `activities` are empty until neither
   does, then each is its own answer, or empty if it failed. That is the whole of "together, and one may fail"
   (AC-10, AC-11). `forkJoin` over `HttpClient` would need its own cancelling and error handling for the same result.
4. **One entry shape in the card.** `weekDays` gives each day its `entries`, sessions and activities sorted by start.
   `WeekCard` turns each into `{ id, icon, title, details }`: a session's details are its duration and sets, an
   activity's are its sport, distance and moving time, leaving out what it doesn't have. The template then has one
   block for the columns and one for the phone's list, with no branch per kind.

No migration: the table and its index came with task 63.

## Changes

- **API** (through the `api-change` skill), in `Features/Activities/`:
  - New `ActivityEndpoints.cs`: `MapActivityEndpoints`, `ListActivities`, `.ProducesValidationProblem()`, 401; ordered
    by `StartedAt`, then ID. The method of that name in `StravaArchiveEndpoints` becomes `MapStravaArchiveEndpoints`;
    `Program.cs` calls both.
  - New `ActivitySummaryResponse.cs`.
  - `ActivityResponse`'s comment "(no endpoint answers it yet)" becomes a pointer to the summary.
- **Contract**: one new path and one new component; the client is regenerated.
- **Database**: none.
- **Web**:
  - `core/icons.ts`: `activity`, `bike`, `footprints`, `mountain`, `mountain-snow`, `waves`. `bike` and `waves` are no
    longer under those names on Lucide's main branch; both are in release 0.545.0, so all six come from it.
  - New `features/home/week-card/sports.ts`: a table from sport type to icon. `sportOf(activity, translate)` gives the
    icon and the name; a type missing from the table (or null) gives `activity` and the raw name. A tab older than a
    sport added to the API later therefore still shows it.
  - New `features/home/week-card/activity-format.ts`: `formatDistance` (null for none or 0, at least 0.1 km, one
    decimal) and the activity's details.
  - `features/history/history-format.ts`: the "1 h 32 min" wording moves out of `formatDuration` into
    `formatDurationSeconds(seconds, format)`, which both use, so the two can't drift apart. `durationOf` keeps its
    signature.
  - `week-card/week.ts`: `weekDays(monday, { sessions, activities }, today, language)`; each day gets `entries` and
    `hasSession`. An activity's day is `Date.parse(localDate)`: midnight UTC of the date, which is how days are already
    represented here.
  - `week-card/week-navigation.ts`: the second resource, as above; `reloadIfFailed` covers both.
  - `week-card/week-card.ts` / `.html`: the entry shape; the tick and "session finished" follow `hasSession`, no longer
    "has entries". The icon sits above the name in a column and before it in the phone's list, and is decorative
    (`rad-icon` without a label is `aria-hidden`), as the sport is written beside it.
  - `public/i18n/{en,pl}.json`: `sports.<SportType>` (57 names; the Polish ones under Decisions, Q2) and `home.week.distance` ("{{value}} km").
- **End-to-end**:
  - `playwright.config.ts`: dummy `Strava__ClientId` and `Strava__ClientSecret` for the API. Without them the Strava
    card, and so the import, is hidden. Nothing calls Strava: that takes a connected account, and no test connects one.
  - `e2e/week.spec.ts`: the test for AC-12. It builds a small English `activities.csv` in memory, dated last week, as a
    fixed sample would drift further into the past. The header needs every kept column, with "Distance" and "Max Heart
    Rate" twice, as the reader takes their second copy.
- **Docs**: `project-scope.md` (the spec's Scope changes); `Features/Activities/CLAUDE.md` (the endpoint, and why its
  type isn't the export's); `web/CLAUDE.md` (Start page); `contracts/README.md` (the one test-only exception, Q1). Nothing changes on the
  server.

## Tests

Each is written first and seen failing, except those marked *guard*, which protect today's behaviour and pass from the
start. API tests are in a new `ActivityEndpointTests.cs` (`tests/…/Features/Activities/`); they insert `Activity` rows
directly, to choose the local start and the UTC start separately.

| Criterion | Test | Where |
| --------- | ---- | ----- |
| AC-1 | Rows at local 00:00 on the 14th and 23:30 on the 20th are in; 23:59:59 on the 13th and 00:30 on the 21st are out. Zones are mixed so that the UTC dates disagree. Earliest first; every field checked on one row | `ActivityEndpointTests` |
| AC-2 | Another user's row in the range is left out; logged out is 401; a demo gets 200 and `[]` | same |
| AC-3 | `from` after `to` (error on `from`); each date missing; `from=yesterday`: 400 `application/problem+json`. `to=9999-12-31` is 200 | same |
| AC-4 | `check-openapi.sh` and `check-api-client.sh` with the regenerated files staged; the diff read as additions only; the existing sessions list tests (*guard*) | contract checks |
| AC-5 | `weekDays` puts an activity on its `localDate` even when its UTC date differs, and sorts it among the day's sessions; the rendered card shows icon, name, sport, distance and time in the column and in the list | `week.spec.ts`, `home.spec.ts` |
| AC-6 | A day with only an activity shows its number, no check icon and no "session finished" | `home.spec.ts` |
| AC-7 | The existing week card cases, with an empty activities answer (*guard*) | `home.spec.ts` |
| AC-8 | The spec's values in both languages, from the real translation files; also 49 m → "0.1 km" | new `activity-format.spec.ts` |
| AC-9 | Every type in `strava-sport-types.json` has an icon and a name in both languages, and no icon or name is left over; the Polish names seen in an archive equal the file's; an unknown and a null type fall back | new `sports.spec.ts` |
| AC-10 | Activities fail: sessions and ticks, no alert. Sessions fail: activities, no tick, no alert | `home.spec.ts` |
| AC-11 | One answer in: still busy, no entries. Second in (or failed): both show. Moving on cancels both requests. `firstLoadDone` waits for both | `week-navigation.spec.ts`, `home.spec.ts` |
| AC-12 | Settings → Strava card → import the file; Home → Previous week: the activity is visible with "34.7 km", and no day is ticked | `e2e/week.spec.ts`, both iPad projects |
| AC-13 | Every check in `deploy.sh` | the checks |

`home.spec.ts` and `week-navigation.spec.ts` end on `httpTesting.verify()`, which fails on an unanswered request, so
their helpers (`render`, `moveWeek`, `answerWeek`, the retry case) answer the activities request too.

## Order of work

1. **API and contract**: `ActivityEndpointTests`, the endpoint, the document, the client (AC-1 to AC-4). Ends green on
   both sides, as nothing in the app uses it yet.
2. **Sports and formats**: icons, names, `sports.ts`, `activity-format.ts`, `formatDurationSeconds` (AC-8, AC-9). Pure
   functions; the page is unchanged.
3. **The card**: `weekDays`, `WeekNavigation`, `WeekCard` and their specs together, as each needs the others to compile
   (AC-5 to AC-7, AC-10, AC-11). Then a look at the real page, wide and phone, light and dark, in Polish: "Jazda na
   rowerze elektrycznym" has to wrap in a column about 100 px wide.
4. **End to end** (AC-12).
5. **Docs**, then every check (AC-13).

## Deploy and risks

- No migration, configuration or new consent. Rolling back is deploying the previous commit.
- An open old tab never calls the new endpoint. A new tab that reaches an old API gets a 404 and shows the sessions
  alone (AC-10).
- The start page now waits for one more request. Both go out together and the query uses the index.
- The dummy Strava settings make the Strava card show in every end-to-end test that opens Settings. The full run shows
  whether one minds.
- The session screen isn't touched, so `/ipad-check` isn't due.

## Decisions

- A moving time of 0 shows none, like a distance of 0. The spec only covers a missing one, and "0 min" says nothing.
- 2026-12-22, Q1: the web spec for AC-9 imports `strava-sport-types.json` from `api/` directly. It is a test-only
  exception to "`contracts/` holds the only files the two sides share", written down in `contracts/README.md`; the
  app's build never reads the file. Rejected: moving it to `contracts/` (the API embeds it and its Docker build only
  sees `api/`, so the production image's build would change for one test); an enum in the contract (an open older tab
  would reject the whole week as soon as the API learns a new sport).
- 2026-12-22, Q2: the Polish sport names. Those seen in the owner's archive stay as they are (Jazda, Jazda wirtualna,
  Jazda na rowerze elektrycznym, Wędrówka, Bieganie, Spacer, Pływanie, Trening, Trening siłowy); the other 48 are the
  app's own wording, below. The English names are those in `strava-sport-types.json`.

| Sport type | Polish | Sport type | Polish |
| ---------- | ------ | ---------- | ------ |
| AlpineSki | Narciarstwo alpejskie | RockClimbing | Wspinaczka |
| BackcountrySki | Skituring | RollerSki | Nartorolki |
| Badminton | Badminton | Rowing | Wioślarstwo |
| Basketball | Koszykówka | Sail | Żeglarstwo |
| Canoeing | Kanu | Skateboard | Deskorolka |
| Cricket | Krykiet | Snowboard | Snowboard |
| Crossfit | Crossfit | Snowshoe | Rakiety śnieżne |
| Dance | Taniec | Soccer | Piłka nożna |
| Elliptical | Orbitrek | Squash | Squash |
| EMountainBikeRide | Jazda na e-MTB | StairStepper | Stepper |
| Golf | Golf | StandUpPaddling | SUP |
| GravelRide | Jazda gravelowa | Surfing | Surfing |
| Handcycle | Handbike | TableTennis | Tenis stołowy |
| HighIntensityIntervalTraining | HIIT | Tennis | Tenis |
| HybridRacing | Wyścig hybrydowy | TrailRun | Bieg terenowy |
| IceSkate | Łyżwiarstwo | Velomobile | Welomobil |
| InlineSkate | Jazda na rolkach | VirtualRow | Wioślarstwo wirtualne |
| Kayaking | Kajakarstwo | VirtualRun | Bieg wirtualny |
| Kitesurf | Kitesurfing | Volleyball | Siatkówka |
| MountainBikeRide | Jazda na rowerze górskim | Wheelchair | Jazda na wózku |
| NordicSki | Narciarstwo biegowe | Windsurf | Windsurfing |
| Padel | Padel | Yoga | Joga |
| PhysicalTherapy | Fizjoterapia | Pickleball | Pickleball |
| Pilates | Pilates | Racquetball | Racquetball |

## Open questions

None.
