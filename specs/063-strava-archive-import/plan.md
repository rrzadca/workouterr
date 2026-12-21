---
spec: spec.md
status: approved
---

# Plan: 63. Import the Strava archive

## Approach

A new API feature, `Features/Activities/`, holds the source-neutral `activities` table. It has three endpoints
under `/api/activities/strava-archive`, and the Strava card gets a section that calls them. The import splits into a
**pure reader** and a **writer**, so the hard part (reading Strava's localised CSV) is tested without a database.

1. **Reading** (`StravaArchiveReader`, pure: text → rows or a refusal):
   - **Records**: a small RFC 4180 reader (`CsvRecords`, Q2) gives each record with its row number. It handles quoted
     fields that hold commas, doubled quotes and line breaks (27 of the owner's 1,159 rows have multi-line
     descriptions), CRLF or LF, and a BOM.
   - **Language**: the first header cell decides it: `Activity ID` → English, `Identyfikator aktywności` → Polish;
     anything else is `UNKNOWN_LANGUAGE`. Each language (`StravaArchiveLanguage`, two static instances) names the
     header of every kept field **and which occurrence** it reads. Every one of those headers must be present, or the
     file is `UNKNOWN_LANGUAGE`. Columns the import doesn't read are ignored, so a column Strava adds later breaks
     nothing.
   - **Which occurrence**: checked against the owner's archive. The second block of columns is written with a dot
     whatever the language (`58597.8`), while the first block is localised (`58,59` km, with a non-breaking space
     above 999). Each field reads the copy that is always filled and not localised:

     | Field | Polish header (occurrence) | English header (occurrence) | Format |
     | ----- | -------------------------- | --------------------------- | ------ |
     | ID | Identyfikator aktywności (1) | Activity ID (1) | whole number, required |
     | Start | Data aktywności (1) | Activity Date (1) | the language's date, UTC, required |
     | Name | Nazwa aktywności (1) | Activity Name (1) | text |
     | Sport | Rodzaj aktywności (1) | Activity Type (1) | text, required |
     | Elapsed time | Czas całkowity (1) | Elapsed Time (1) | whole seconds (the 2nd copy is empty in 24 rows) |
     | Moving time | Czas ruchu (1) | Moving Time (1) | seconds, dot decimal |
     | Distance | Dystans (2) | Distance (2) | metres, dot decimal |
     | Elevation gain | Suma przewyższeń (1) | Elevation Gain (1) | metres, dot decimal |
     | Max heart rate | Maksymalne tętno (2) | Max Heart Rate (2) | dot decimal |
     | Average heart rate | Średnie tętno (1) | Average Heart Rate (1) | dot decimal |
     | Calories | Kilokalorie (1) | Calories (1) | dot decimal |
     | Commute | Aktywność w ramach dojazdu (1) | Commute (1) | `true` / `false` |

     Numbers parse with the invariant culture. An empty optional cell is null; a non-empty cell that doesn't parse is
     `BAD_ROW`.
   - **Dates**: own month tables, not `CultureInfo("pl-PL")`. Polish: `19 gru 2026, 09:02:03` with `sty lut mar kwi
     maj cze lip sie wrz paź lis gru` (all 12 seen in the owner's file). English: `Dec 19, 2026, 9:02:03 AM`. A table
     in code doesn't change with the container's ICU version, and its test lists every month.
   - **Sports**: `strava-sport-types.json` (embedded, read strictly through `EmbeddedJson` like
     `strava-exercise-types.json`). It lists every `sport_type` of Strava's API reference (`Ride`, `VirtualRide`,
     `WeightTraining`, …), each with its name as the English and the Polish archive write it. A Polish name is filled
     only where it has been seen in a real archive: the owner's nine now, the rest as they turn up. A name not in the
     table imports with no type (AC-4).
   - **Local start**: `TimeZoneInfo.ConvertTimeFromUtc(start, zone)`, stored as a `timestamp without time zone`.
2. **Writing** (`StravaArchiveImporter`, scoped, one transaction):
   - A per-user advisory lock (`pg_advisory_xact_lock`) comes first, so two imports by the same user run one after
     the other, never into the unique index.
   - It then loads the user's three sets of data:
     - the `STRAVA_ARCHIVE` activities (about 1,200 rows, tracked);
     - the activity IDs their `StravaUpload`s recorded;
     - the start times of their finished sessions.
   - Own uploads are dropped from the file's rows first: by ID, or a `WeightTraining` row within 60 s of a session's
     start.
   - Then, by Strava ID: a row with no stored activity is added; a stored activity whose values differ is updated
     (counted only when EF finds a change); a stored activity missing from the file is removed when it starts no
     later than the file's newest row. An own upload stored by an earlier import is "missing" too, so it goes.
   - The user's `StravaArchiveImport` row (counts, time) is written last, and one `SaveChanges` commits it all.

**Transport**: a `multipart/form-data` POST with two fields, `file` and `timeZone` (Q1). The CSRF guard learns to let
`multipart/form-data` through on endpoints that declare it, and still checks the Origin.

Alternatives considered:

- **Parsing in the browser** and sending JSON rows: the rules would live in TypeScript, away from the C# tests that
  the spec's criteria name. Each client would also need the language tables.
- **Upsert in SQL** (`INSERT … ON CONFLICT`): fewer round trips, but it can't count "updated only when changed"
  without extra SQL, and EF's change tracker does that over 1,200 rows in well under a second.
- **Staging table + merge**: suits millions of rows; here it adds a table and a step for nothing.

## Changes

- **API** (through the `api-change` skill):
  - `Features/Activities/`:
    - `Activity.cs`: the entity.
    - `ActivitySource.cs`: the enum, `StravaArchive` ↔ `STRAVA_ARCHIVE`.
    - `StravaArchiveImport.cs`: the last import.
    - `ActivityResponse.cs`: the export's item.
    - `StravaArchiveEndpoints.cs`: `MapActivityEndpoints`, tag `Activities`, `RequireAuthorization`, and the
      `DemoUsersRejected` filter on the group (403, AC-13).
    - `StravaArchiveContracts.cs`: responses and the problem.
    - `StravaArchiveReader.cs`, `StravaArchiveLanguage.cs`, `CsvRecords.cs`, `StravaSportTypes.cs` +
      `strava-sport-types.json`: the reading.
    - `StravaArchiveImporter.cs`: the writing.
    - `ActivityServices.cs`: `AddActivities()`.
    - `CLAUDE.md`: the feature's notes.
  - Endpoints:
    - `POST /api/activities/strava-archive` (`ImportStravaArchive`): form fields `file` (`IFormFile`) and `timeZone`
      (string).
      - It answers 200 `StravaArchiveResponse`.
      - A refused file is 400 `StravaArchiveImportProblem`: `reason` (`TOO_LARGE`, `UNKNOWN_LANGUAGE`, `EMPTY`,
        `BAD_ROW`) and `row` (for `BAD_ROW`). The shape is the same as `StravaConnectProblem`.
      - A time zone that isn't a known IANA zone is a 400 validation problem on `timeZone`. The check is the one
        `CreateDemoRequest.Validate` makes; it moves to a shared `IanaTimeZones.IsKnown` in
        `Infrastructure/Validation/`.
      - `.DisableAntiforgery()`: since .NET 8, binding a form adds antiforgery metadata, and without ASP.NET's
        antiforgery middleware the request would fail. The CSRF guard does that job here.
      - The request body is capped at 6 MB (`RequestSizeLimitAttribute` as endpoint metadata). A file between 5 MB and
        6 MB gets `TOO_LARGE` from the handler, and anything larger a 413 from Kestrel before it is buffered (the app
        checks the size first, so only a hand-made request gets the 413). The cap's effect is proved by a test (AC-7).
    - `GET /api/activities/strava-archive` (`GetStravaArchive`): `StravaArchiveResponse { lastImport:
      StravaArchiveImportResponse? { importedAt, added, updated, removed }, activityCount }`.
    - `DELETE /api/activities/strava-archive` (`DeleteStravaArchive`): 204. It runs two `ExecuteDelete`s in one
      transaction.
    - All three work whether Strava is configured or connected.
  - `Features/Auth/CsrfGuard.cs`: a body must be JSON, **or** `multipart/form-data` on an endpoint carrying the new
    `AcceptsMultipartForm` metadata. `WebApplication` puts `UseRouting` first, so the guard can read the endpoint. The
    Origin check is unchanged.
    - A cross-site form can send `multipart/form-data` (a "simple" request), but its Origin is the other site's, so
      the guard still refuses it, and the `SameSite=Strict` cookie stays the second line.
    - `CsrfGuardTests` gains: multipart to a JSON endpoint is still 415, and multipart from another Origin to the
      import is 403.
  - `Features/Export/DataExport.cs`: `List<ActivityResponse>? Activities = null`, always filled by `LoadAsync`, ordered
    by start. It is optional in the document (the `api-change` rule for a new response field); `CurrentFormatVersion`
    stays 1. No endpoint answers `ActivityResponse` yet, so `DataExportSchemaTransformer` leaves its schema inline (it
    only points at existing components).
  - `Program.cs`: `AddActivities()`, `MapActivityEndpoints()`.
  - Logs: one `[LoggerMessage]` at Information, "Strava archive imported ({Language}: {Added} added, {Updated}
    updated, {Removed} removed)", and one at Information for a refusal with its reason and row. Nothing from a row is
    logged.
- **Database** (migration `AddActivities`, generated):
  - `activities`:
    - `id` uuid, generated by the API.
    - `user_id`, cascading from `users`.
    - `source` varchar(16), stored by its C# name like the other enums.
    - `source_id` varchar(32). Strava IDs reach 21,396,718,245 (a `bigint`), but Garmin's may not be numbers, so it
      is text.
    - `name` text.
    - `sport` varchar(64): the raw name.
    - `sport_type` varchar(32), nullable.
    - `started_at` timestamptz, `time_zone` varchar(64), `local_started_at` timestamp.
    - `distance_meters`, `elevation_gain_meters`, `average_heart_rate`, `max_heart_rate`, `calories`: numeric,
      nullable. They are kept as the file writes them, never rounded.
    - `moving_time_seconds`, `elapsed_time_seconds`: integer, nullable.
    - `commute`: boolean.
  - Indexes: unique `(user_id, source, source_id)`, used by the import and the "one copy" rule; `(user_id,
    local_started_at)`, used by the week (task 64).
  - `strava_archive_imports`: key `user_id`, cascading from `users`; `imported_at`, `added`, `updated`, `removed`.
  - No existing rows are touched: two new, empty tables.
- **Web**:
  - `features/settings/strava-archive.ts`: `StravaArchiveService` (root). It holds an `httpResource` for `GET`
    (`parse: GetStravaArchiveResponse.parse`), loaded only for a logged-in, non-demo user. It also has
    `import(file, timeZone)`, an `HttpClient` POST of `FormData` (the browser sets the boundary; the client version
    header comes from the interceptor), which sets the resource's value from the answer, and `deleteAll()`.
    - `archiveImportFailure(error)` turns a 400 into `{ reason, row }` through the generated problem schema; anything
      else becomes `unreachable` / `serverError` (`core/api/request-error.ts`).
  - `features/settings/strava-archive-section/`: `StravaArchiveSection`, inside `StravaCard` under the connected block
    or the connect button (so it shows whether connected or not), and not rendered for a demo user. It holds:
    - the help line;
    - a hidden `<input type="file">` whose `accept` is bound from the component (`.csv,text/csv`), since the lint
      rejects literal attributes;
    - the `rad-button` that opens it, `[loading]` while importing;
    - a check of `file.size` against 5 MB before anything is sent (`TOO_LARGE` at once);
    - the last import's line (`Intl` date in the user's language; the counts through `plural.ts`);
    - the delete button and the reason under the button (`role="alert"`, as the card's notices).
  - `features/settings/delete-strava-archive-dialog/`: `DeleteStravaArchiveDialog` (title, the count, Cancel /
    Delete), opened with `RadDialog`.
  - Translations, `public/i18n/en.json` and `pl.json`, under `settings.strava.archive.*`: help, import, importing,
    lastImport (with `{{date}}`, `{{added}}`, `{{updated}}`, `{{removed}}`), delete, the dialog's texts, one message
    per reason (`BAD_ROW` with `{{row}}`; `UNKNOWN_LANGUAGE` says to set Strava to English or Polish and request the
    archive again; `TOO_LARGE` with the limit).
  - Legal: `public/i18n/legal/{en,pl}.json` get the spec's paragraph, the "what we store" item and the heading
    "Strava"; `legal-details.ts`'s `legalVersion` becomes the day the build is deployed.
- **End-to-end**: none. The Strava card shows only when the API has Strava credentials, and the end-to-end API has
  none, so the section can't be reached there. AC-17 (the owner on the iPad) covers the flow; the unit tests cover
  the component.
- **Docs and server**:
  - `project-scope.md`: the spec's Scope changes.
  - `implementation-plan.md`: the spec's Plan changes (task 64 reworded, task 65 added).
  - New `api/src/Workouterr.Api/Features/Activities/CLAUDE.md`; `api/CLAUDE.md` names it among the large features.
    The CSRF guard's multipart exception goes in `api/CLAUDE.md` with the shared rules.
  - `web/.../features/settings/CLAUDE.md`: the archive section and the dialog.
  - Nothing changes on the server: no configuration, and Caddy sets no body limit.
  - `/ipad-check` is not due, since the session screen is untouched. AC-17 is the owner's own check.
- **Test samples** (`api/tests/Workouterr.Api.Tests/Features/Activities/samples/`, copied to the output):
  - `activities-pl.csv`: about 12 rows of the owner's archive, made by a one-off script kept outside the repository.
    It keeps all 104 columns, at least one row of each of the nine sports and one with a multi-line description. It
    renumbers the IDs, replaces the names ("Aktywność 1"), and blanks the description, private note, gear, file name
    and weather columns.
  - `activities-en.csv`: the same rows with English headers, sport names and dates, hand-built from Strava's English
    format until the owner's English archive arrives. It is then replaced by an anonymised copy, and its test stays
    the same.
  - The owner reviews both files before they are committed.

## Tests

Each is written first and seen failing (most fail by not compiling, or with a 404 from a route that doesn't exist
yet, which is the reason they should fail).

| Criterion | Test | Where |
| --------- | ---- | ----- |
| AC-1 | `Import_PolishSample_StoresEveryActivity`: POST the Polish sample with `Europe/Warsaw`; every row is in `activities` with each field as the table above reads it (checked whole for three rows: a ride, a weight training, the multi-line one), and the answer says `added` = row count. | `api/tests/…/Features/Activities/StravaArchiveImportTests.cs` |
| AC-2 | `Import_EnglishSample_StoresEveryActivity`: the same over the English sample, with the same expected values. | same |
| AC-3 | `Import_LateEveningUtc_GetsNextLocalDay`: a one-row file built in the test, `19 gru 2026, 23:30:00`, Warsaw → `local_started_at` 2026-12-20 00:30. Reader unit tests add every month of both tables, and English 12 AM / 12 PM. | same; `StravaArchiveReaderTests.cs` |
| AC-4 | `Import_UnknownSport_KeepsRawNameWithoutType`. | `StravaArchiveImportTests.cs` |
| AC-5 | `Import_LeavesOutOwnUploads`: a `StravaUpload` row with `ActivityId` set (added straight to the database, as `AccountDeletionTests` does), a finished session at T. The file has that ID, Weight Training at T+60 s (left out), Weight Training at T+61 s (kept), and Run at T (kept). | same |
| AC-6 | `Reimport_AddsUpdatesAndRemovesUpToTheNewestRow`: first file A; second file with one changed, one new, one missing older; one stored row (from A) newer than the second file's newest. Answer 1 / 1 / 1, and the rows are as the spec says. Plus `Reimport_SameFile_CountsNothing` (0 / 0 / 0: "updated" means changed). | same |
| AC-7 | A theory over the refusals: a 5 MB + 1 byte file → `TOO_LARGE`; a CSV with other headers and a PNG's bytes → `UNKNOWN_LANGUAGE`; the header row alone → `EMPTY`; a bad date, a bad number and a repeated ID → `BAD_ROW` with its row. Each runs after a first good import and checks the stored rows and the last import are unchanged. A 7 MB body → 413. | same |
| AC-8 | `Import_UnknownTimeZone_Answers400` (`Mars/Olympus`): a validation problem keyed `timeZone`. | same |
| AC-9 | `Get_AfterImport_AnswersLastImportAndCount`, `Get_WithNone_AnswersZero`. | same |
| AC-10 | `Delete_RemovesOnlyThisUsersImport`: two users import; one deletes; theirs is 0 and no last import, the other's unchanged. | same |
| AC-11 | `Disconnect_KeepsImportedActivities` (through `FakeStrava`); `AccountDeletionTests` counts `activities` and `strava_archive_imports` (its guard test fails until both are counted) and imports a file in its setup. | same; `AccountDeletionTests.cs` |
| AC-12 | `ExportEndpointTests`: after an import, `workouterr-export.json` has `activities` with `source: "STRAVA_ARCHIVE"` and `formatVersion` 1. | `ExportEndpointTests.cs` |
| AC-13 | `OtherUsersActivities_AreNeverTouched` (covered with AC-10 for delete; import and get checked too), `DemoUser_Gets403` on all three. | `StravaArchiveImportTests.cs` |
| AC-14 | `Import_LogsNoActivityData`: after the Polish import, no captured log line (`GetFakeLogCollector`) contains any name, raw sport or date text of the sample. | same |
| AC-15 | `strava-archive-section.spec.ts`: help and button shown; a picked file posts `FormData` with `file` and `timeZone`, and the line shows the date and counts; each reason shows its message (`BAD_ROW` with the row); a file over 5 MB shows `TOO_LARGE` with no request; delete opens the dialog with the count, Cancel sends nothing, Delete sends `DELETE`. `strava-card.spec.ts`: a demo user doesn't get the section. | `web/.../features/settings/strava-archive-section/`, `strava-card/` |
| AC-16 | `StravaSportTypesTests`: the file parses strictly; types unique and each in Strava's `SportType` list (copied into the test from the API reference); names unique per language; the owner's nine Polish and nine English names map. | `api/tests/…/Features/Activities/StravaSportTypesTests.cs` |
| AC-17 | Manual: after the deploy, the owner imports the real `activities.csv` from Files on the iPad and sees "1,030 new" (or the count it gives). | the owner |
| AC-18 | `legal-page.spec.ts` checks the new paragraph's key text in both languages; the existing consent specs (`consent-due.spec.ts`: an account accepted on the previous date is due) run against the new `legalVersion`. | `web/.../features/legal/`, `features/consent/` |

Besides the criteria:
- `CsvRecordsTests`: quotes, doubled quotes, line breaks inside quotes and their row numbers, CRLF, a BOM, and an
  unclosed quote, which is a `BAD_ROW` on its row.
- The contract checks: `check-openapi.sh` and `check-api-client.sh` with the regenerated files staged, and the
  document's diff read (additions only).

## Order of work

Each step ends with `dotnet build`, `dotnet test` and the web checks green.

1. **Reading, pure.**
   - Make the samples and show them to the owner.
   - `CsvRecordsTests`, `StravaArchiveReaderTests` (both languages, every month, the table's fields, the refusals as
     reader results) and `StravaSportTypesTests` red.
   - Then `CsvRecords`, `StravaArchiveLanguage`, `StravaSportTypes` with its JSON, and `StravaArchiveReader`. Green.
     Nothing is reachable yet.
2. **Storage.**
   - `Activity`, `StravaArchiveImport`, their `AppDbContext` mapping and the `AddActivities` migration.
   - `AccountDeletionTests`' guard goes red, then the two tables are counted. Green.
3. **Endpoints.**
   - The `StravaArchiveImportTests` cases (AC-1 to AC-11, AC-13, AC-14) and the new `CsrfGuardTests` red.
   - Then `AcceptsMultipartForm` in the guard, `IanaTimeZones`, `StravaArchiveImporter` and the endpoints. Green.
4. **Export.** AC-12 red, then the `activities` field. Green.
5. **Contract.** Rebuild, read the document's diff, `npm run generate:api-client`, stage both, and run both check
   scripts. The app doesn't call the endpoints yet.
6. **Web.**
   - `strava-archive-section.spec.ts`, the dialog's spec and the `strava-card.spec` demo case red.
   - Then the service, the section, the dialog and both languages' keys. Green, with `npm run lint` and
     `npm run build`.
7. **Legal.** AC-18 red, then the texts and `legalVersion`. Green.
8. **Docs, scope and plan.** The notes, `project-scope.md` and `implementation-plan.md`. Then every check `deploy.sh`
   runs, `npm run e2e` included, since the consent page is now due for every test user (the `logIn` fixture already
   accepts it).

## Deploy and risks

- **Migration**: two new tables, nothing existing changes. The bundle runs before the new API starts.
- **Rollback**:
  - The previous images ignore the new tables, so rolling back needs only the old images; the tables stay, unused.
  - The previous app's `legalVersion` is older than what users accepted meanwhile, so nobody is asked again.
- **Consent again**: the new `legalVersion` sends every account to the consent page on its next load, an expected
  effect of the spec's decision. Set the date to the deploy day in the build's last commit.
- **Old clients**: nothing they call changes. The export gains an optional field, and an open tab never sees the
  section until it reloads.
- **The CSRF guard** loosens for one endpoint and one content type only. Its tests prove JSON-only still holds
  everywhere else, and that the Origin check holds on the import.
- **Memory**: the import reads the whole file, at most 5 MB, plus about 1,200 tracked entities. Fine on the server's
  RAM; the request's 6 MB cap keeps a ZIP picked by mistake from being buffered to disk.
- **The English format** is hand-built until the owner's English archive arrives. If Strava writes it differently,
  English imports refuse with `UNKNOWN_LANGUAGE` or `BAD_ROW` (never partly stored), and the sample and the table are
  fixed then.

## Decisions

The plan's own questions; the spec's are in its Decisions. All decided with the owner on 2026-12-21.

- **Q1, multipart form.** The file travels as `multipart/form-data` (`file`, `timeZone`): the standard shape for an
  upload, the API gets the file's bytes and checks their size. The CSRF guard lets `multipart/form-data` through only
  on endpoints carrying `AcceptsMultipartForm`, and keeps the Origin check. Rejected: the file's text inside a JSON
  body (no guard change, but a size rule on a string and the file escaped inside JSON).
- **Q2, our own CSV reader.** `CsvRecords`, a small RFC 4180 reader with its own tests, as `SetsCsv` already writes
  the format by hand: it gives the row numbers `BAD_ROW` needs across multi-line fields, and adds no package to the
  vulnerability check. Rejected: CsvHelper.
- **Q3, rows as a spreadsheet numbers them.** `BAD_ROW`'s number counts records, the header being row 1, so a
  multi-line description is one row, as Numbers shows the file on the iPad; the message says "row". Rejected: the
  file's line, which drifts by one per multi-line row above it. The spec's wording follows ("row", not "line").

## Open questions

None.
