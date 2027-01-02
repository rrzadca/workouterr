# Strava

Loaded when you work on this folder. The conventions every feature shares are in `api/CLAUDE.md`.

- Strava (`Features/Strava/`): `strava-exercise-types.json` (embedded) is a copy of Strava's exercise types from its
  uploads docs page ("Supported Exercises"; Strava has no endpoint for them), grouped by the page's families, each with
  the tracked metrics and muscle groups a new exercise made from one of its types starts with. `StravaExerciseTypes`
  reads it strictly and makes each type's English label from its code (`Label`). Refresh it by hand when Strava adds
  types; `StravaExerciseTypesTests` checks it (unique `UPPER_SNAKE` types, every family with its defaults, the family
  count). `GET /api/strava/exercise-types` answers the families in the page's order; the types are strings, not an
  enum in the document.
- Strava connection (`Features/Strava/`): `StravaOptions` (`Strava:ClientId`, `Strava:ClientSecret`; without both,
  `GET /api/strava/connection` answers `available: false`, and an endpoint filter on the group of the other
  connection endpoints answers 404). `StravaClient` is a typed `HttpClient` for Strava's OAuth endpoints (code
  exchange, refresh, deauthorize); a 400 from the token endpoint is `StravaRejectedException` (the code or the grant is
  gone), anything else, 401 and 429 included, an `HttpRequestException` (502 to the app). `StravaConnection` (key: the
  user's ID; one user per athlete, unique index) keeps the tokens encrypted with Data Protection;
  `StravaConnectionService` owns it: `ConnectAsync` (the athlete check, backed by the index for a race; connecting
  another athlete revokes the previous one first), `DisconnectAsync` and `GetAccessTokenAsync`, which refreshes a
  token within 5 minutes of expiry under a row lock (`SELECT … FOR UPDATE`, so one refresh runs at a time per
  connection) and saves the rotated refresh token at once. `POST /api/strava/authorize` answers Strava's page,
  its `redirect_uri` the request's Origin + `/settings/strava` (checked by the CSRF guard) and its `state` the user's
  ID, time-limited by Data Protection (`StravaAuthorizationState`, 15 minutes, nothing stored). `POST
  /api/strava/connection` checks the state and the granted `activity:write` before exchanging the code, and answers
  `StravaConnectProblem` (`reason`) when it can't connect; `DELETE` revokes at Strava first (a rejected refresh token
  counts as already revoked) and keeps the connection when Strava can't be reached. API tests run against
  `FakeStrava` (`factory.Strava`), whose answers follow from the request alone (see the class).
- Strava activity (`Features/Strava/StravaActivityBuilder`): a pure function, finished session + its exercises + the
  user's language → `StravaActivity` (the upload's form fields and the strength-training JSON, in the format task S1
  checked by hand: `start_time` in UTC, `utc_offset` of the session's time zone at the start, `elapsed_time`, one
  `sets` item per logged set of a linked exercise), or null when no such set exists (nothing is uploaded). The
  description is the bare total weight lifted ("2,580 kg") in the user's number format, or null when it is 0. The file's
  `creator.name` is `workouterr.app`, a constant rather than configuration: Strava matches the exact text to its list of
  known devices, so every environment must send the same. Unit tests only (`StravaActivityBuilderTests`), no database.
- Strava upload (`Features/Strava/`): an outbox. The session save that finishes a session (a first save of a
  finished one included; never a history edit) adds a `StravaUpload` row (key: the session's ID) in its own
  transaction when the user's connection has auto upload on and the session's routine has `SendToStrava` on
  (`StravaUploadOutbox`; task 132), and wakes the worker (`StravaUploadSignal`). Both are read only there, so an upload
  already queued goes whatever they become, and a session kept off leaves no row.
  `StravaUploadWorker` (hosted service, idle without Strava configured) runs rounds: `RunDueAsync` takes each due row
  in its own scope, then sleeps until the next is due, a wake, or 5 minutes. `StravaUploader` claims a row with one
  `UPDATE … FOR UPDATE SKIP LOCKED` that leases it (moves `next_attempt_at` 10 minutes on), so two API instances never
  take the same row and a crash mid-upload is retried; then builds the activity (`NOTHING_TO_SEND` when null), sends
  it (`StravaClient.UploadAsync`, multipart) and polls (`GetUploadAsync`, every 5 s, failed after an hour of
  "still processing" answers: `ProcessingSince` restarts after a failed poll, which uses up a retry instead). A 5xx,
  429, timeout or unexpected error is retried after 1 m, 5 m, 15 m, 1 h, 3 h, 6 h, 12 h, then `FAILED`; another 4xx, or
  an error in Strava's answer, fails at once; "duplicate of" (the session ID is the external ID) is `UPLOADED`, with
  the earlier activity's ID when Strava names it. A rejected refresh token or a 401 sets the connection's
  `NeedsReconnect`: its uploads wait without using retries, and connecting again clears it and wakes the worker.
  Disconnecting deletes the user's uploads. `GET /api/strava/connection` answers `needsReconnect` and `lastUpload`
  (the latest row, with the session's routine name and start). Logs carry IDs only (the worker adds the `UserId`
  scope itself). API tests remove the hosted worker and drive `RunDueAsync` on a `FakeTimeProvider`; only
  `StravaUploadTests` makes upload rows (one class, so its tests run one at a time), and `FakeStrava` answers uploads
  by the activity's name (see the class).
