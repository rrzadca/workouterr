# Activities

Loaded when you work on this folder. The conventions every feature shares are in `api/CLAUDE.md`.

- `Activity` (`activities`): an activity from outside the app, source-neutral (`ActivitySource`: `STRAVA_ARCHIVE`, or
  `GARMIN`, written by `Features/Garmin/`) with the source's own ID as text (`source_id`; unique per user and source).
  It stores the UTC start, the IANA zone it is dated in (Garmin: the UTC offset, `+01:00`) and the local start
  (`timestamp without time zone`, indexed with the user for the list's range query, below). Numbers are `numeric` as the
  file wrote them, times whole seconds. Cascades from the user; never tied to the Strava connection.
- The reads (`ActivityEndpoints`), both mapped outside the archive's group, so a demo reads its template's activities
  (`Features/Demo/`) and doesn't get 403:
  - `GET /api/activities` (`ListActivities`): the activities, earliest first, filtered wholly in SQL. `from` and `to`
    are optional: the start page's week sends both (the stored local start falls on the dates, both included), the
    history neither, so it gets every one (`ActivitySummaryResponse`). Its `hasRecording` (task 124), an `EXISTS` as the
    details', is for the size of the details dialog, which opens before its details have loaded.
  - `GET /api/activities/{id}` (`GetActivity`): one with everything the details dialog shows
    (`ActivityDetailsResponse`), its local start as a date and a time of its own. `stravaActivityId` (task 128), for the
    link to Strava, is the archive's `source_id` read as a number, else null: for Garmin's, and for a demo's `demo-1`.
  - `GET /api/activities/{id}/recording` (`GetActivityRecording`, task 123): the recording as stretches of points, a stretch being the time between
    two pauses; 404 without one. `RecordingPointRules` (domain) thins it out to about `ActivityRecordingResponse.MaxPoints`. Its averages
    (task 135) are worked out on every read, never stored: `RecordingAverageRules` over every sample, but the heart rate is the
    activity's own when it has one, and the speed is its distance over its moving time. In the points' units; the browser only
    converts and writes them. Optional in the document. The details'
    `hasRecording` is an `EXISTS`, so the samples aren't read.
  - `DELETE /api/activities/{id}` (`DeleteActivity`, task 131), beside them, so a demo may too: always 204, as a session's. It takes the
    user's lock (`ActivityWrites`), as a writer that has just read the row would fail to update it. Nothing is remembered: a
    sync or an import that still lists the activity adds it again.
  - Neither of the first two answers the export's `ActivityResponse`: its `localStartedAt` has no offset, which the generated zod schema
    for `date-time` refuses, so every answer with an activity would fail to parse.
- `ActivityRecording` (`activity_recordings`, task 123): one row per activity, an array per value, in the device's exact units (positions: 2³¹ are 180
  degrees; speed: mm/s). Source-neutral; written by `Features/Garmin/`. Not in the export.
- Steps (task 100): `ActivitySteps.Of` is the one rule for both sources, applied when storing: a whole number from 1 up
  on a sport of `OnFootSports`, else null. `OnFootSports.ChartLines` is also the Progress page's list for its chart of
  walks and runs. Rows stored before get theirs from the next import or sync, which update what differs.
- Gym trainings recorded beside a session (task 101): `RecordedGymTrainings.Contains` is the one rule for both sources, a
  `WeightTraining` activity that overlaps a finished session or starts within 60 s of its start. It is applied when
  storing, to the sessions as they are then: a stored one goes with the next import or sync. Each writer loads the
  sessions itself, the import every one, Garmin's sync those its rows can reach.
- The Progress page's distance charts read the stored activities too (`Features/Progress/DistanceChartEndpoints`), by
  sport type and local start: an activity without a type, or without a distance, is on none.
  The fitness chart (`FitnessChartEndpoint`, task 91) reads every one, by its times, sport type and average heart rate.
- Strava archive import (`/api/activities/strava-archive`, tag `Activities`; every endpoint 403 for a demo through
  `DemoUsersRejected`, and none needs Strava configured or connected):
  - Reading is pure (`StravaArchiveReader`: text, zone, `StravaSportTypes` → rows or a refusal; unit tests, no
    database). `CsvRecords` is a small RFC 4180 reader numbering records as a spreadsheet does (header row 1, a
    multi-line field one row). `StravaArchiveLanguage` holds English and Polish: the header of each kept field and
    which occurrence (Strava repeats headers: the second block is written with a dot whatever the language, so
    distance and max heart rate read the second copy), and month tables in code (not `CultureInfo`, which follows the
    host's ICU). The first header cell picks the language; a missing kept header is `UNKNOWN_LANGUAGE`, extra columns
    are ignored. Dates in the file are UTC. `OptionalColumns` (the bike, the tags and the steps) may be missing, or
    beyond the end of a short row. The steps are the only number that never refuses a file: an odd one is null.
  - `ArchiveRideTypes` (task 77): a `Ride`'s sport type by its bike, an `EBikeRide`'s by its tags; the bike and the tags
    are never stored. `Activity.Sport` keeps the archive's own name ("Jazda") beside the new type. A new bike is a line in
    its list and another import, which updates the stored rides.
  - `strava-sport-types.json` (embedded, read strictly): every `sport_type` of Strava's API reference with the name
    each language's archive writes. A Polish name is filled only once seen in a real archive; an English name not
    yet checked against one is Strava's English UI name. `NameOf` reads it the other way, for the demo's activities.
    `StravaSportTypesTests` holds the reference's list.
  - Writing (`StravaArchiveImporter`): one transaction behind a per-user `pg_advisory_xact_lock` (`ActivityWrites`,
    shared with Garmin's sync); an activity Garmin already gave is skipped (starts within 60 s); copies of a
    session left out (an upload's recorded activity ID, or `RecordedGymTrainings`); add / update (counted only when EF
    finds a change) / remove (imported activities missing from the file, up to its newest start); the user's `StravaArchiveImport` row (counts and time) is replaced. Logs carry the language and counts only.
  - `POST` takes `multipart/form-data` (`file`, `timeZone`): `AcceptsMultipartForm` lets it past the CSRF guard,
    `DisableAntiforgery` drops the check form binding adds, and `RequestSizeLimit` caps the body at 6 MB (Kestrel
    answers 413; the in-memory test server enforces no size, so that test runs the API on Kestrel). A file over 5 MB
    is `TOO_LARGE` from the handler; a refused file is 400 `StravaArchiveImportProblem` (`reason`, `row`).
- Tests: `tests/…/Features/Activities/`. A web spec reads `strava-sport-types.json` too (`contracts/README.md`): a
  sport added here fails it until the app has its icon and names. `samples/activities-{pl,en}.csv` are 14 anonymised rows of the owner's
  archive (IDs from 1000000001, names replaced, private columns blanked; the English one hand-built until an English
  archive arrives, then replaced, its tests unchanged), copied to the test output; `ArchiveSamples` builds files from
  them. The real archive is never committed.
