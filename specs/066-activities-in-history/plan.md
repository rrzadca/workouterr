---
spec: spec.md
status: approved
---

# Plan: 66. Strava activities in the history

## Approach

Two small reads in the API, one merged list in the page, and a card of its own for an activity.

1. **`GET /api/activities` with optional dates.** `DateOnly? from = null, DateOnly? to = null`, as in `ListSessions`; each
   date given adds its own `Where`. `from > to` is false when either is null, so today's check stays as it is. The
   query already filters on the user and the stored local start, both in the index.
2. **`GET /api/activities/{id:guid}` (`GetActivity`)** looks up by ID and user together, else 404. It answers a new
   `ActivityDetailsResponse`.
   - Its start is `localDate` (`DateOnly`) and `localStartTime` (`TimeOnly`). Checked with the installed orval and zod:
     a `time` format becomes `zod.iso.time()`, which accepts what .NET writes ("10:02:03"). The page never needs the
     zone, which for Garmin is only an offset.
   - Not the export's `ActivityResponse`: its `localStartedAt` is refused by the generated schema (task 64).
   - The `guid` constraint keeps `/api/activities/strava-archive` apart from it.
3. **One entry type in the list.** Sessions and activities become `HistoryEntry`: kind, ID, `day` (midnight UTC of its
   local date, as `localDay` gives and the week card uses) and the record. Sorted by `day`, then by start, latest
   first.
   - The day comes first because the month comes from it. Sorted by the moment alone, an entry from New York and one
     from Warsaw around the turn of a month could alternate months, and a heading would appear twice (AC-6).
   - Headings and date tiles are written from `day` in UTC for both kinds, so three `Intl.DateTimeFormat` objects serve
     the whole list. Creating one is the slow part: for 1,100 rows, measured in Node on the Mac, 82 ms with a new one per
     value (as `dayTile` and `byMonth` do now) and 1.3 ms with shared ones. An iPad is slower (AC-17).
4. **`ActivityCard`, a component that loads its own activity** from an `activityId` input (`httpResource`). Picking
   another changes the request, which cancels the old one and drops its value; picking a session destroys the card. So
   an old answer can't show under a new pick (AC-13), and `History` gains no second set of loading and error states.
   The session's card stays where it is; its request is simply not made while an activity is shown.
5. **Each kind has a state of its own**: loading, loaded or failed. Sessions are loaded only with both exercise lists,
   and failed as soon as any of the three requests fails. The page waits until neither kind is loading. An
   `httpResource` keeps its error while it reloads, so the notice and the other list stay in place during a retry.

Alternatives rejected: one endpoint that merges both kinds (spec, Q3); a virtual scroll for the list (the CDK's needs
rows of one height, and month headings break that; see step 6 of the order of work for what happens if the list is slow).

## Changes

- **API** (through the `api-change` skill), in `Features/Activities/`:
  - `ActivityEndpoints.cs`: optional dates; `GetActivity` (401, 404 Problem Details), also outside the archive's group, so
    a demo gets 404 and not 403. The readable form of Garmin's key, now written inside the list's query, moves to one
    function both reads use.
  - New `ActivityDetailsResponse.cs`: ID, name, sport, sport type, source, local date, local start time, distance, moving
    and elapsed time, elevation gain, average and max heart rate, calories, commute.
  - The comments that say both dates are required, and that the other values are only in the export, are corrected.
- **Contract**: `from` and `to` lose `required`; one path and one component are added. The client is regenerated.
- **Database**: none.
- **Web**:
  - **New folder `features/activities/`**: `sports.ts`, `activity-format.ts` and their specs move there from
    `home/week-card/`, as two pages now use them and neither should import from the other's card. The key
    `home.week.distance` moves to `activities.distance`.
  - `activity-format.ts` gains the card's values, each null when missing or when it would read 0: elapsed time (as the
    moving time), elevation gain (whole m), heart rates (whole bpm), calories (whole kcal). Distance and moving time
    keep their functions.
  - New `history/history-entries.ts` (pure): the entry type, the merge and its order, the filter, and the months with
    their date tiles. It replaces `byMonth` and `dayTile` in `history-format.ts`, whose cases move with them.
  - New `history/activity-card/`: the card (name, commute badge, full date and time, sport with icon, a `<dl>` of
    values, the source), its spinner, its error with Try again, and the 404's "no longer stored".
  - `history/history.ts` / `.html`: the activities request, the two states, the filter, the notice and the merged rows.
    The filter and the notice sit above both columns: three 44 px choices don't fit the list's 240 px in portrait. The
    filter is the radio group the progress page already uses as a stand-in for a segmented control (radinf-ui #40).
  - `public/i18n/{en,pl}.json`: the texts below.
- **End-to-end**: `activityArchive` moves from `week.spec.ts` to `fixtures.ts` with its upload steps, as
  `importActivityArchive(page, name, startedAt)`; a new test in `history.spec.ts`.
- **Docs**: `project-scope.md` (the spec's Scope changes); `Features/Activities/CLAUDE.md`. The history notes in
  `web/CLAUDE.md` are already about 15 lines, so they move to `features/history/CLAUDE.md` with the additions, and the
  start page's notes point to `features/activities/`. Nothing changes on the server.

### Behaviour the spec leaves open

- **What stays shown.** The entry on screen is pinned as the picked one when the filter changes, on Try again and after a
  session is edited. Otherwise a user who never picked anything would see the card jump: back from a filter, or after
  moving the latest session's start before a later activity.
- **A filter with nothing in it** (Sessions, for a user with activities only) shows the "No finished sessions yet"
  message under the filter, which stays.
- **Sessions fail and there are no activities**: the whole page shows its error, as today, since there is nothing to
  list. Activities fail and there are no sessions: the notice, above the usual empty message.
- **While the notice shows**, the filter counts as All.

### Texts

| Where | English | Polish |
| ----- | ------- | ------ |
| Filter (its label) | Show | Pokaż |
| Filter | All / Sessions / Activities | Wszystko / Treningi / Aktywności |
| List's label (screen readers) | Sessions and activities | Treningi i aktywności |
| Page loading | Loading your history… | Wczytywanie historii… |
| Both failed | Couldn't load your history. | Nie udało się wczytać historii. |
| Notice, sessions | Couldn't load your sessions. Only activities are listed. | Nie udało się wczytać treningów. Lista pokazuje tylko aktywności. |
| Notice, activities | Couldn't load your activities. Only sessions are listed. | Nie udało się wczytać aktywności. Lista pokazuje tylko treningi. |
| Card failed | Couldn't load the activity. | Nie udało się wczytać aktywności. |
| Card, 404 | This activity is no longer stored. | Ta aktywność nie jest już zapisana. |
| Values | Distance, Moving time, Elapsed time, Elevation gain, Average heart rate, Max heart rate, Calories | Dystans, Czas ruchu, Czas całkowity, Przewyższenie, Średnie tętno, Maksymalne tętno, Kalorie |
| Units | km, m, bpm, kcal | km, m, ud./min, kcal |
| Badge | Commute | Dojazd |
| Source | Imported from the Strava archive / From Garmin Connect | Zaimportowano z archiwum Stravy / Z Garmin Connect |

## Tests

Each is written first and seen failing, except those marked *guard*, which protect today's behaviour and pass from the
start.

| Criterion | Test | Where |
| --------- | ---- | ----- |
| AC-1 | Three activities over three years: no dates gives all, earliest first; `from` alone and `to` alone include their own date. The cases for a missing date, 400 today, are replaced by these | `ActivityEndpointTests` |
| AC-2 | The existing range tests, the reversed range and `from=yesterday` (*guard*) | same |
| AC-3 | A Strava ride with every value, and a Garmin activity with none and a key without a sport type ("Motorcycling"): every field, and the raw JSON's `localStartTime` is "10:02:03" | same |
| AC-4 | No dates: another user's activity is left out. By ID: another user's, an unknown one and a demo's request are 404 Problem Details; logged out is 401 on both reads | same |
| AC-5 | `check-openapi.sh`, `check-api-client.sh`, the diff read as compatible; `GetActivityResponse` and `ListActivitiesResponse` parse the JSON the API test saw, one from each source | contract checks, `activity-format.spec.ts` |
| AC-6 | Entries from Warsaw and New York around 1 December: one list, each month once, latest first, each on its local date | new `history-entries.spec.ts` |
| AC-7 | Rows with and without distance and moving time, in both languages, with their icon | `activity-format.spec.ts` (moved), `history.spec.ts` |
| AC-8 | A later activity opens the page; deleting a session between two activities shows the next entry; editing the latest session's start keeps its card | `history.spec.ts` |
| AC-9 | Each choice lists its kind under its own months; an entry filtered out is replaced; back to All keeps the card | `history-entries.spec.ts`, `history.spec.ts` |
| AC-10 | No activities: no filter, and the existing cases with an empty activities answer (*guard*); only activities: listed, and Sessions shows the empty message | `history.spec.ts` |
| AC-11 | Every value, label and unit, in both languages; badge and source; no Edit, Delete or note about targets | new `activity-card.spec.ts` |
| AC-12 | Nulls and zeros, and 0.4 m or 20 s that would round to 0: no line, only name, date, sport and source | `activity-card.spec.ts`, `activity-format.spec.ts` |
| AC-13 | Session, then activity, then session, answering late: the first request is cancelled, and only the last pick shows | `history.spec.ts` |
| AC-14 | Each of the three failures alone: the other kind, the notice, and Try again asks only for what failed (`httpTesting.verify()`); both: the page's error | `history.spec.ts` |
| AC-15 | A 500 offers Try again, which loads it; a 404 says it is no longer stored, without the button | `activity-card.spec.ts` |
| AC-16 | Save a session, import a later ride, open History: the ride's card has "34.7 km", no Edit, no Delete; pick the session: Edit opens its editor | `e2e/history.spec.ts`, both iPad projects |
| AC-17 | By hand on the iPad after the deploy; rehearsed locally in step 6 | manual |
| AC-18 | Every check `deploy.sh` runs | the checks |

`history.spec.ts` ends on `httpTesting.verify()`, which fails on an unanswered request, so its `render` helper answers the
activities request in every existing test.

## Order of work

1. **API and contract** (AC-1 to AC-5): tests, both reads, the document, the client. The week keeps sending both dates, so
   the app is unchanged.
2. **Move the shared files** to `features/activities/`, with the translation key. No behaviour changes: the existing
   specs pass with only their paths edited.
3. **Pure parts** (AC-6, AC-7, AC-9, AC-12): the values' formats, `history-entries.ts`, the texts.
4. **`ActivityCard`** (AC-11, AC-12, AC-15), on its own, not yet on the page.
5. **The page** (AC-8 to AC-10, AC-13, AC-14): `history.ts` and its template. Then a look at the real page, landscape and
   portrait, light and dark, in Polish.
6. **The full list**: 1,100 generated activities in the local database, the page opened in WebKit, and the time to open
   and to switch the filter measured. If it is noticeable, rows off screen skip their rendering
   (`content-visibility: auto`), one CSS property on the row; not added without a measurement that asks for it.
7. **End to end** (AC-16).
8. **Docs**, then every check (AC-18).

## Deploy and risks

- No migration, configuration or new consent. Rolling back is deploying the previous commit.
- An open old tab keeps sending both dates and gets today's answer. A new tab that reaches an old API gets a 400 without
  dates, and shows the sessions with the notice.
- **Size of the answer**: roughly 250 KB of JSON for 1,100 activities (an estimate, about 230 bytes each), compressed by
  Caddy. History now also waits for this request; all four go out together.
- **After the deploy**: AC-17 on the real iPad. The session screen isn't touched, so `/ipad-check` isn't due.

## Open questions

None.
