# Sessions

Loaded when you work on this folder. The conventions every feature shares are in `api/CLAUDE.md`.

- Sessions (`Features/Sessions/`): `Session` → `SessionExercise` → `ExerciseSet` (named apart from the domain's
  `SessionSet`). The client makes every ID (`ValueGeneratedNever`), so a repeated save finds the same rows. `Version`
  is EF's concurrency token: a save from an older version throws `DbUpdateConcurrencyException`. A unique index over
  the user's rows with `finished_at IS NULL` (`ix_sessions_user_id_in_progress`) allows one session in progress per
  user. Names (routine, plan, exercise) are copied in, so past sessions never change; a set is logged when `LoggedAt`
  is set. `PlanEntryId` (optional in the request) is the plan entry the session was done for: stored by the first save,
  when it must be an entry of the session's routine in one of the user's plans (any: removed entries and archived plans
  too, as an old client may store a session later), with that plan's name copied into `PlanName`; a later save may leave it
  out but not change it.
- Session endpoints (`SessionEndpoints`): `PUT /api/sessions/{id}` (`SaveSession`) sends the whole session, rows in
  order, with the `version` it is based on (0 for a new one). `SessionSaver` does the saving, for the watch too
  (`Features/Watch/`), and answers a `SessionSaveResult` that each caller turns into its own response. The API copies the names in when a row is created and
  deletes stored rows the request leaves out. A save that changes nothing (`ChangeTracker.HasChanges()` after applying
  it) answers with the stored session whatever its version, so a retry is never a conflict. A changing save on an old
  version, or one leaving a second session in progress, is 409 `SessionConflictProblem` (`reason`, and the stored
  session to offer instead). The version decides before the rules that depend on what is stored: a save on an old
  version that breaks one (such as reopening a session another device finished) is the 409, not a 400. The concurrency
  token and the unique index catch the races the checks miss. Two first saves of a new session at once collide on
  `pk_sessions` (or the in-progress index), and the loser is saved again over the stored row (once: colliding again on
  the key means another user's session has the ID, so it is 404); the check that a new row's ID is unused skips this
  session's own rows for that reason. A save based on a version above 0 with no row stored is 404: a late save never
  brings a discarded session back (a first save, version 0, can: nothing records discarded IDs). Times are stored in
  UTC to the microsecond (`ToStored`), so a retry compares equal. A finished session stays finished and keeps its rows (history edits change values only).
  `GET /api/sessions/in-progress` is 204 when there is none; `DELETE ?version=` discards with the same version check
  (one `ExecuteDelete` with the version in its condition; 409 `STALE_VERSION` otherwise) and is idempotent (204 when
  the session is already gone). Changing an exercise's tracked metrics once it is in a session is a 400 on `Metrics`;
  `ExerciseResponse.isUsed` (optional, so older clients aren't broken) says which exercises that is.
  An exercise with a logged set must have a target (the next prefill starts from it and the logged sets: `BaseRules`).
- Session start (`SessionStartEndpoint`): `GET /api/sessions/start/{routineId}` (`GetSessionStart`) (`FindStartAsync`, shared with the watch) answers the
  routine's entries (removed ones left out) with the target from `PrefillRules.Find` and the previous numbers of the
  session exercise it came from (logged sets, note, start time and time zone, routine name, and `isFromThisEntry`:
  false when the target came from the exercise's last time elsewhere). Worked out on every call from the finished
  sessions' exercises of the routine's exercises that have a logged set and a target (older saves could lack one); a
  mark is applied with the strategy and the number of sets its entry (in whichever routine) has now. Nothing is saved: the session starts
  with its first `PUT`. `GET /api/sessions/prefill/{exerciseId}` (`GetExercisePrefill`) answers the same for one
  exercise without an entry (a swap or an extra, added mid-session): `PrefillRules.Find` with no entry, so the last
  time it was done in any session, `isFromThisEntry` always false.
- Session preload (`SessionPreloadEndpoint`): `GET /api/sessions/preload` (`GetSessionPreload`) answers what old
  clients keep on the device to start and finish sessions without the API: the active routines, the active exercises
  plus those the session in progress holds, the active plan with its rotation (`PlanEndpoints.FindActivePlanAsync`,
  shared with `GetActivePlan`), and `history`: only the past session exercises `PrefillRules.Find` picks (for each
  active routine entry with it, and for each exercise sent without one), each with its target, mark, entry strategy
  (`ProgressionStrategyResponse`), note and logged sets, grouped by session, latest first. Prefill over that history
  finds what it finds over the whole one, so an old client runs the same rule on it (the start endpoints'
  `LoadHistoryAsync` and `LoadPreviousAsync` are shared). `recentSessions` (optional) has every session finished in
  the last 9 days (times, routine name, logged sets' count), for the start page's week. Deprecated in the document
  (an operation transformer sets `deprecated`): the app no longer calls it, and it stays for old clients.
- Session history (`SessionHistoryEndpoint`): `GET /api/sessions` (`ListSessions`) answers every finished session,
  latest start first, as `SessionSummaryResponse` (times, names, version, the logged sets' count and the weight
  lifted: Σ weight × reps of the logged sets, worked out in SQL). All in one answer (a few hundred rows a year) for
  History. The optional `from` / `to` (ISO dates, both included, either may be left out; `from` after `to` is a 400 on
  `from`) keep the sessions whose start's local date, in their own time zone, is in the range: the start page's week.
  The query narrows the rows by UTC, a day wider on each side than the range (every offset is within a day), and the
  handler keeps the exact local dates in C#, with .NET's time zone data: the data that validated the zone on save.
  Never `AT TIME ZONE` in SQL: PostgreSQL's tzdata can lack a zone .NET accepted, and one such row would fail the
  whole list with a 500. Paging would come as more optional
  parameters, so a client that sends none keeps the whole answer. `GET /api/sessions/{id}`
  (`GetSession`) answers one session with its rows, 404 for another user's. Edits and deletions are the live session's
  `PUT` and `DELETE` on the version the client shows: a finished session keeps its rows and stays finished, so only
  values, targets, marks, notes and the start and finish times change.
