# Garmin

Loaded when you work on this folder. The conventions every feature shares are in `api/CLAUDE.md`; the stored
activities are `Features/Activities/`. Product rules: `project-scope.md`, Garmin.

- **Owner only**: Garmin's terms forbid sharing a key, so no endpoint takes one. `GarminConnectionService` connects and
  disconnects for the CLI (`Infrastructure/Cli/GarminCommands`), a process of its own: the API learns of a change from
  the database. `GarminConnection` (key: the user's ID) holds the key encrypted (`GarminKeyProtector`, Data Protection)
  and the sync's state; a replaced key keeps `ConnectedAt`.
- `GarminClient`: a typed `HttpClient` for the key's exchange (the answer is a bare JWT; only its `exp` is read) and the
  activity list (100 a page, oldest first) and an activity's original file. Checked against the real API on 2026-12-22: a bad key and a bad token are
  both a plain 401 (`GarminKeyRefusedException`, `GarminTokenRefusedException`). `GarminActivity` reads only the
  fields that are stored. Its own HTTP logs are removed (`RemoveAllLoggers`): they name every address, and a file's holds the activity's ID. `Steps` is a `JsonElement?`: a number type would
  throw on an odd value and fail the sync (task 100).
- Garmin accepts only TLS 1.3. The Linux image has it; .NET on macOS needs
  `DOTNET_SYSTEM_NET_SECURITY_USENETWORKFRAMEWORK=1` (`api/CLAUDE.md`, Commands). Both checked with a made-up key.
- `GarminAccessTokens` (singleton): the 24-hour access tokens, in memory only, replaced an hour before they expire.
  There is no refresh token; `GarminTokenSource` replaces a token refused early once per request.
- `GarminActivitySync.SyncAsync`: reads every page, then reconciles in one transaction under the user's lock
  (`ActivityWrites.LockAsync`, shared with the archive's import), so a failed sync changes no activity. It asks from
  the day before its first moment, because Garmin filters by local date. Stored rows are found by window and by ID, as a
  start can be edited. A connection replaced or deleted while Garmin was answering stores nothing. `GarminSyncGate` lets
  one sync run at a time. An unreadable activity fails the whole sync, so a changed format never removes anything.
- **Recordings** (task 123; `specs/123-activity-recordings/`): after each good sync the worker runs a round of `GarminRecordingDownloads`, three
  files, newest first. "Sync now" runs none. Waiting means a Garmin activity without an `ActivityRecording` (`Features/Activities/`) and without a
  `GarminRecordingFailure` that is given up or not due yet, so nothing is queued. What may pass (404, no FIT file, 5xx, a timeout) is tried five times
  (`RetryDelays`); an `UnreadableRecordingException` gives up at once. A 429 sets `PausedUntil` and `NextSyncAt` but not `LastSyncFailed`, and a sync that ends
  during the pause keeps it.
  - `GarminRecordingFile` unpacks the ZIP (size counted, not believed), `FitRecordingReader` reads the FIT file; both pure. Garmin's SDK (namespace
    `Dynastream.Fit`) answers the format's marks for "invalid" (255, 65535, …) instead of null, and throws several exception types for a damaged file.
    Only the reader and the tests' `FitFiles` import it: its `DateTime` and `File` clash with .NET's.
  - The SDK's licence: none of its source or documentation in this public repository, and the images stay private.
  - Seen in the owner's files: a watch leaves up to 31 s between samples, so only a timer stop is a pause; MyWhoosh writes no timer events.
- **Earlier recordings** (task 127; `specs/127-earlier-recordings/`): `GarminEarlierRecordings.StartAsync`, for the card's button and the CLI, only
  matches: it reads Garmin's whole list and stores a `GarminActivityMatch` per archive activity found (`EarlierActivityMatching`, pure). The rounds
  above then find more activities waiting, so there is nothing to resume.
  - It holds `GarminSyncGate`, and reads what is free after taking the user's lock, as the CLI is another process. Unlike in a sync, an unreadable entry is
    passed over; only when all are is the answer `UNREADABLE`.
  - `FindNextAsync` looks at the matches only when no Garmin activity waits. A 429 on one of their files also sets
    `EarlierRecordingsPausedUntil` (24 h). `GarminConnectionState` stores the refused keys and pauses met outside a sync.
  - An archive activity outlives `disconnect --delete-activities`, which deletes its match, recording and failure: a download stores only while the match is there.
  - `CountAsync` counts from the rows; `GarminEndpoints.ReadStatusAsync` is the one answer of all three endpoints with the card's state.
- `GarminWeightImport` (tasks 111 and 112, `POST /api/garmin/weights/import`): Garmin's weights take the place of the user's on the
  same dates; other dates keep theirs. `GarminWeights.From`
  is the pure part (grams to one decimal, the limits after rounding, the last of the day); the service deletes and adds in one
  transaction under the same lock, keeping the row of a date that already has just that weight. No usable weight is a failure too. A failure is a 409 with its `reason` (`GarminWeightImportProblem`). It never writes
  `GarminConnection`. An imported `BodyWeight.AddedAt` is the moment of the weighing. The answer's shape was checked with the owner's key on
  2026-12-27 (`specs/111-garmin-weight-import/spec.md`): grams, no ID, no source, and one request holds the whole history.
- `ActivityWrites.IsSameActivity` (60 s) is the rule for one activity in two sources; the import applies it too.
  `RecordedGymTrainings` (`Features/Activities/`, task 101) is the rule for strength training beside a session, also shared.
- `GarminSyncWorker` looks for due connections every minute (`NextSyncAt`); it isn't a `ScheduledJob`, which is a daily
  cleanup.
- `garmin-sport-types.json` (embedded): every type of Garmin's list with its parent and, where one fits, the app's sport
  type. `Activity.Sport` keeps Garmin's raw key; `ListActivities` answers `GarminSportTypes.Label` of it, the export the
  key. `GarminSportTypesTests` checks the file against `specs/065-garmin-activities/garmin-activity-types.md`, a copy
  of Garmin's list (reading it again needs a key).
- Rolling the API back past this feature: the older one can't read `GARMIN` rows, so its export fails until they are
  deleted (`garmin disconnect <email> --delete-activities` first).
- Tests (`tests/…/Features/Garmin/`): `FakeGarmin` keeps an account per key; `FitFiles` makes FIT files and their ZIPs (never commit a real one). The classes share one collection, as a
  worker round takes every due connection; a test elsewhere that stores a connection sets `NextSyncAt` far ahead.
