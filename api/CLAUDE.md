# API

ASP.NET Core Minimal API on .NET 10. Run every command from `api/`.

- `src/Workouterr.Api`: the host (`Program.cs`) and two folders. `Features/<Feature>/` holds everything one feature owns
  (endpoints, requests and responses, entity, services): `Account`, `Auth`, `Demo`, `Email`, `Exercises`, `Export`, `Health`, `Plans`,
  `Progress`, `Registration`, `Routines`, `Sessions`, `Settings`, `Strava`, `Users`. `Infrastructure/` holds what every feature shares: `Persistence` (`AppDbContext`,
  migrations), `Diagnostics`, `Compatibility` (client version check), `Validation`, `OpenApi` (document transformers),
  `Json` (`WireNames`; `EmbeddedJson`, the strict reader of the bundled JSON files), `Cli` (command mode) and `Jobs`
  (scheduled jobs). A new
  feature gets its own folder under `Features/`; namespaces follow the folders.
- `src/Workouterr.Domain`: pure domain rules, no ASP.NET Core or EF Core references. `Progression/`:
  `ProgressionRules.Apply` (target + mark + strategy → next target). `Sessions/`: `PrefillRules.Find` (exercise,
  routine entry if any, finished sessions → target and the session exercise it comes from, or null) and
  `PreSelectRules.Mark` (the routine entry's sets against the target → increase or keep). `Plans/`:
  `RotationRules.Find` (a plan's entries, its removed entry IDs and the finished sessions' plan entries → the suggested
  entry and the entry each of its routines counts as). `Charts/`: `ChartRules.Points` (tracked metrics, the finished
  sessions' logged sets of one exercise (`Sessions/SessionSets`) → one point per session, oldest first). `Records/`:
  `RecordRules.Records` (the same input → the best record and the rep-max table, each record with the session that
  first set it). The TypeScript `domain` library repeats
  pre-select (the session screen marks each exercise as it is logged), so that rule changes in both; progression,
  prefill, rotation, charts and records are C# only (the browser gets their answers from the API).
- Domain tests run the shared cases in `../contracts/domain-cases/` (copied next to the test build output as
  `domain-cases/`): `DomainCaseFile<TInput, TExpected>.Load` reads a file strictly (an unknown or missing field fails),
  and a theory takes each case's description as its row, so every case is its own test.
- `tests/`: xUnit v3 on Microsoft.Testing.Platform (opted into in `global.json`). API tests share one `ApiFactory`
  (assembly fixture): the API in memory against a Testcontainers PostgreSQL with the migrations applied.
- Shared build settings (target framework, nullable, warnings as errors) live in `Directory.Build.props`; project
  files only add what is specific to them.
- Errors are Problem Details (`application/problem+json`), never ad-hoc error bodies.
- Logging (`Infrastructure/Diagnostics/`): `ILogger` with `[LoggerMessage]` methods. Outside Development the console
  writes one JSON object per line (`appsettings.json`; Development keeps the readable `simple` format). `UserLogScope`
  adds the logged-in user's `UserId` to every line of a request; never log an email, a note or a workout value.
  `UnhandledExceptionLogger` logs each unhandled exception once, at Error, with the user's ID and the failed route's
  pattern (from `IExceptionHandlerFeature.Endpoint`, never the path, which can hold a token), and answers 500 Problem
  Details; `BadRequestExceptionHandler`, registered before it, answers `BadHttpRequestException` 400 without
  logging. `POST /api/client-errors` logs the Angular app's uncaught errors the same way, at most 30 a minute for all
  callers together (rate limiter, 429). `EmailRedaction` replaces anything shaped like an email with `[email]` in
  text the API doesn't write itself (the browser's errors, Identity's messages in the CLI). API tests read the logs
  through `factory.Services.GetFakeLogCollector()`; `TestUsers` creates and logs in test users.
- Endpoints are Minimal API handlers with typed results (`Results<Ok<T>, ProblemHttpResult>`), a name
  (`WithName`, the client's function name) and a tag, so the OpenAPI document describes them fully.
- JSON (`Program.cs`): enums travel by their wire names, numbers only as JSON numbers (so the document types them
  `number`, not `number | string`), and a request record's constructor parameter without a default must be in the
  body. Optional request fields get a default (`= null`).
- Request validation: data annotations on the request record (published in the document, so the browser's zod schema
  has them); rules across fields in `IValidatableObject.Validate`. An annotation the generator doesn't publish gets a
  schema transformer (`Infrastructure/Validation/`: `DecimalPlacesAttribute` → `multipleOf`, `EachInRangeAttribute`
  → the items' `minimum` / `maximum`, `EmailAddressAttribute` → a `pattern` with the attribute's own rule). Limits that only the request checks are constants on the request type; the
  entity keeps only what its columns need. A body or parameter that can't be bound is a 400 Problem Details in every
  environment (`BadRequestExceptionHandler` answers Development's `BadHttpRequestException`).
- Query binding parses enums by their C# names, so an enum in the query string is bound as a string and read with
  `WireNames.TryParse`; an operation transformer on the endpoint shows the enum in the document.
- Every account is created by `UserCreationService` (the CLI, registration and demo accounts): the user and a copy of the
  starter exercises (`Features/Exercises/starter-exercises.json`, embedded; English and Polish texts) in one
  transaction, or in the caller's when one is open (registration deletes the invite in it). The password rule is
  `User.PasswordMinLength`, shared by Identity's options and every request that sets a password.
  `StarterExercisesTests` checks the file against `ExerciseRequest`'s limits in every language; every entry has a
  known `stravaExerciseType`, so new accounts start linked.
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
  description is the total weight lifted in the user's number format, or null when it is 0. Unit tests only
  (`StravaActivityBuilderTests`), no database.
- Strava upload (`Features/Strava/`): an outbox. The session save that finishes a session (a first save of a
  finished one included; never a history edit) adds a `StravaUpload` row (key: the session's ID) in its own
  transaction when the user's connection has auto upload on (`StravaUploadOutbox`), and wakes the worker
  (`StravaUploadSignal`).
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
- Exercise link: `Exercise.StravaExerciseType` (nullable) must be a type `StravaExerciseTypes.IsKnown` accepts
  (`ExerciseRequest.Validate`, which gets the service from the `ValidationContext`). It was added to the request after
  the other fields, so it is an `init` property, not a constructor parameter: the JSON reader sets it only when the
  body has the field, and `HasStravaExerciseType` tells a field left out (update keeps the stored link, so an older
  client never clears it) from `null` (unlinks). A later optional field that update must keep follows the same
  pattern.
- Routines (`Features/Routines/`): create and update send the whole routine, its entries in order, so reordering is
  an update. An entry with an ID keeps its row (and history), one without is new, a stored entry left out is
  soft-deleted (`IsRemoved`) and can't come back. Rules that need the database (the entry belongs to the routine,
  its exercise is the user's, unchanged, not archived when new, has a rep ladder exactly when it tracks
  WEIGHT_REPS and a time ladder (`TimeLadder`, whole seconds, 1 s – 1 h a rung) exactly when it tracks WEIGHT_TIME)
  are checked in `RoutineEndpoints.ValidateAndApplyAsync`, keyed like request validation (`Entries[2].RepLadder`).
  Both ladders have the same request limits (1–10 rungs, strictly ascending). Which values a set and a target hold
  per metric combination is `TrackedMetricsExtensions` (`TracksWeight`, `TracksReps`, `TracksTime`, in the domain; `WeightPairedValue`: the reps or time a weight goes with). The rule that an active routine never holds an archived exercise (`project-scope.md`,
  Routines) answers 409 `ExerciseInRoutinesProblem` to archiving an exercise and 409
  `RoutineWithArchivedExercisesProblem` to restoring a routine.
- Training plans (`Features/Plans/`): `Plan` → `PlanEntry`, like a routine: create and update send the whole plan (at
  least one routine, a routine may be there twice), an entry with an ID keeps its row, one left out is soft-deleted;
  `PlanEndpoints.ValidateAndApplyAsync` checks the entry belongs to the plan, its routine is the user's, unchanged, and
  not archived when new. `Plan.IsActive`: at most one per user (`ix_plans_user_id_active`, unique over the rows where
  it is set); `PUT /api/plans/active` (`SetActivePlan`, a plan's ID or null) clears the old one and sets the new one
  in one transaction (archived: 409; a race the index catches: 409), and archiving clears it. `GET /api/plans/active`
  (`GetActivePlan`) answers the plan with its rotation, 204 without one; `GET /api/plans/{id}/rotation` any plan's
  (`RotationResponse`: next entry, each routine's entry as `choices`, the last session done with it). The rotation is
  worked out on every call from the finished sessions whose `PlanEntryId` is one of the plan's entries, removed ones
  included. Archiving a routine that an active plan holds is 409 `RoutineInPlansProblem`; restoring a plan that holds
  archived routines is 409 `PlanWithArchivedRoutinesProblem`.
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
  order, with the `version` it is based on (0 for a new one); the API copies the names in when a row is created and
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
  An exercise with a logged set must have a target (the next prefill is that target).
- Session start (`SessionStartEndpoint`): `GET /api/sessions/start/{routineId}` (`GetSessionStart`) answers the
  routine's entries (removed ones left out) with the target from `PrefillRules.Find` and the previous numbers of the
  session exercise it came from (logged sets, note, start time and time zone, routine name, and `isFromThisEntry`:
  false when the target came from the exercise's last time elsewhere). Worked out on every call from the finished
  sessions' exercises of the routine's exercises that have a logged set and a target (older saves could lack one); a
  mark is applied with the strategy its entry (in whichever routine) has now. Nothing is saved: the session starts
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
  lifted: Σ weight × reps of the logged sets, worked out in SQL). All in one answer (a few hundred rows a year); paging
  would come as optional query parameters, so a client that sends none keeps this answer. `GET /api/sessions/{id}`
  (`GetSession`) answers one session with its rows, 404 for another user's. Edits and deletions are the live session's
  `PUT` and `DELETE` on the version the client shows: a finished session keeps its rows and stays finished, so only
  values, targets, marks, notes and the start and finish times change.
- Progress (`Features/Progress/`): `GET /api/progress/exercises/{exerciseId}` (`GetExerciseProgress`) answers the
  exercise's tracked metrics, its chart points (`ChartRules.Points` over the finished sessions' logged sets of it,
  every routine, swaps and extras included) and its records (`RecordRules.Records` over the same sets), each point
  and record with its session's ID, start and time zone. `GET /api/progress/records` (`ListPersonalRecords`) answers
  the best record of every exercise that has one, in no order (the client sorts by name). Both are worked out on every
  call, so a history edit shows at once. Archived exercises too; another user's exercise is 404.
- Export (`Features/Export/`): `GET /api/export` (`ExportData`) answers `workouterr-export.zip`, `no-store`, streamed
  into the response as it is compressed (`ZipArchive.CreateAsync`; the account is read and the sessions' time zones
  looked up first, so a failure is still a 500 Problem Details). `workouterr-export.json` is `DataExport`: a format version (`CurrentFormatVersion`; raised only
  by a change that isn't backward compatible), the email, the settings and every exercise, routine, plan and session
  (the one in progress too) in the types their endpoints answer with. `DataExportSchemaTransformer` adds it to the
  document's components, its properties pointing at those types' components. `sets.csv` (`SetsCsv`): one row per
  logged set, RFC 4180, UTF-8 without a BOM, invariant numbers (a weight keeps its stored places, `62.50`) and times
  on the session's own clock with its offset. .NET 10's async ZIP still writes synchronously when an entry closes, so
  the endpoint sets `AllowSynchronousIO` for its own request. `ExportEndpointTests` unzips an export and checks both
  files.
- Email (`Features/Email/`): a feature composes an email with `EmailTemplates.Compose` (template, the recipient's
  language, address, placeholder values; `ComposeWithLink` for the templates whose one placeholder is `{link}`, built
  with `EmailOptions.AppLink`) and sends it with `IEmailSender`; `SmtpEmailSender` (MailKit) sends plain
  text over SMTP, one connection per email, to the server in `EmailOptions` (`Email:*`: Brevo in `appsettings.json`,
  Mailpit in Development; checked when the first email is sent, so the API starts without it). `Email:AppUrl` is the
  app's address, the start of every link in an email (the production domain, `http://localhost:4200` in Development). The texts are in
  `email-templates.json` (embedded): one entry per `EmailTemplate`, subject and body as `TranslatedText` (every
  language required), placeholders in braces (`{displayName}`) that `Compose` fills, failing on a missing or extra
  value; `EmailTemplatesTests` checks every template is there once with the same placeholders in every language. The
  log line names the template only. A failure leaves `SendAsync` as `EmailNotSentException`: the original's type and
  redacted message, without the original (an SMTP refusal can quote the address, and a logged exception writes out
  its inner ones). An endpoint whose answer must not show whether it sent an email (open registration, resending the
  verification) queues it instead (`EmailQueue`, in memory): `EmailQueueWorker` (hosted service) sends after the
  response, in order, and logs a failure without retrying. API tests send to the `Mailpit` container
  (`factory.Mailpit`), each to its own address, and read the emails back with `MessagesToAsync`, or
  `WaitForMessagesToAsync` for queued ones (`ApiFactory` keeps the worker running); Mailpit refuses
  `Mailpit.RefusedAddress` (it accepts example.com only).
- Invites and registration (`Features/Registration/`): `InviteService.CreateAsync` (the CLI's `invite create`) refuses
  a registered address and, in one transaction, replaces any earlier invite for it (unique `normalized_email`; an
  invite created for it at the same moment is refused), stores an `Invite` with the SHA-256 of a random 32-byte
  base64url token, valid 7 days, and sends the `INVITE` email with `{Email:AppUrl}/register?invite=<token>` in the
  invite's language; a failed send rolls it all back, so the earlier link still works. It answers
  `InviteCreation.Created` or `Refused` with an `InviteRefusal`. The token is never printed or logged. `GET /api/auth/invites/{token}` (`GetInvite`) answers the invite's email; `POST
  /api/auth/register` (`Register`: email, password, optional display name, invite token) is rate limited
  (`AuthAction.Register`, keyed by the email sent) and redeems it with `InviteService.RedeemAsync` (an
  `InviteRedemption`): in one transaction, it deletes the invite (`ExecuteDelete`: of
  two redemptions at once, the second deletes nothing) and creates the account verified, in the invite's language,
  then logs the user in (`ReplacesCurrentLogin`). Both answer one 404 for an unknown, used, replaced or expired invite,
  or one sent with another email. Both kinds of registration take an optional `AcceptedTermsVersion` (the date the
  terms and privacy policy the form showed took effect): `UserCreationService` stores it on the user with the creation
  time (`User.AcceptedTermsVersion`, `User.TermsAcceptedAt`), null when it is left out (older clients, the CLI).
  `RegistrationOptions.RequireInvite` (`Registration:RequireInvite`, default on):
  while on, a request without an invite token is a 400 on `InviteToken`. `ExpiredInvitesJob` (`expired-invites`)
  deletes invites past their expiry.
- Open registration and email verification (`Features/Registration/OpenRegistrationService`): with `RequireInvite` off,
  `Register` without a token answers 202 with no body whatever the address: a new one gets an unverified account
  (in the request's `language`, English when left out) and the `VERIFY_EMAIL` email; a verified account's address
  gets `REGISTRATION_ATTEMPT` (the account is untouched, the password hashed anyway for the timing); an unverified
  account is deleted and registered again in one transaction, so whoever reads the inbox sets the password. A malformed address is a 400 on `Email` (before
  anything is looked up: `[EmailAddress]` on `RegisterRequest`, published as a `pattern` by `EmailAddressTransformer`).
  The answer's timing still differs between a verified address and a new one (`project-scope.md`, a known
  trade-off). Every attempt counts towards the limit (`AuthAction.Register`, no `SucceededAsync`), as each
  sends an email. The link is `{Email:AppUrl}/verify-email?user=<id>&token=<token>`: Identity's email confirmation
  token from `EmailVerificationTokenProvider` (Data Protection, 24 hours, its own options so the reset token can get
  another lifespan), base64url-encoded again. `POST /api/auth/verify-email` (`VerifyEmail`: user ID, token) answers
  204, again for a link already used, or one 404 for an unknown user or an altered or expired token, and logs nobody
  in. `POST /api/auth/resend-verification` (`ResendVerification`: email) always answers 202 and queues a new link only
  for an unverified account (`AuthAction.ResendVerification`, every request counted). Login refuses an unverified
  account with the wrong-password answer (`RequireConfirmedEmail`). `User.CreatedAt` (set by `UserCreationService`;
  accounts older than the column got the migration's time) drives `UnverifiedAccountsJob` (`unverified-accounts`),
  which deletes unverified accounts 7 days after creation, with everything they own (cascade). `UserCreationService`
  takes `emailConfirmed` (true for the CLI and invites) and answers an address taken at the same moment (Identity's
  `UserNameIndex`) as `DuplicateUserName`, like one taken earlier; `UserCreationService.IsAddressTaken` tells both
  apart from Identity's other refusals.
- Password and email changes (`Features/Account/`): `PasswordService` and `EmailChangeService`, with their own token
  providers like the verification link's (`PasswordResetTokenProvider`, 1 hour; `EmailChangeTokenProvider`, 24
  hours; `AccountServices`). An email's link carries Identity's token base64url-encoded again (`Email/LinkToken`, also
  used by the verification link). `POST /api/auth/forgot-password` (`RequestPasswordReset`) always answers 202 and
  queues `PASSWORD_RESET` (`{Email:AppUrl}/reset-password?user=<id>&token=<token>`) for any account, verified or not
  (`AuthAction.PasswordReset`, every request counted); `POST /api/auth/reset-password` (`ResetPassword`) sets the new
  password (400 on `NewPassword` for Identity's rules), marks the address verified (the link came by email) and logs
  nobody in, or answers one 404 for an unknown user or an altered, used or expired token. `/api/account` (tag
  `Account`, logged in): `POST /password` (`ChangePassword`: current password, 400 on `CurrentPassword` when wrong;
  `AuthAction.ChangePassword`, failures counted) then `RefreshSignInAsync`, which rewrites this request's login with
  the new stamp, so only the other devices are logged out. `POST /email` (`ChangeEmail`: new address and the password,
  400 on `Password` or `NewEmail`; `AuthAction.ChangeEmail`, every request counted) stores `User.PendingEmail` and
  answers the settings; `POST /email/resend` (`ResendEmailChange`, every request counted) and `DELETE /email`
  (`CancelEmailChange`). A registered address gets no link, with the same answers. `POST
  /api/auth/confirm-email-change` (`ConfirmEmailChange`, no login) checks the token against the pending address (its
  purpose names it, so an earlier pending address's link fails; cancelling clears the address), moves it to `Email`
  and `UserName`, which changes the security stamp (every device logs in again), and queues `EMAIL_CHANGED` (`{email}`)
  to the old address; one 404 otherwise. Every reset, change and confirmation changes the stamp, so a pending email
  link sent before a password change stops working. `SettingsResponse.pendingEmail` is optional.
- Account deletion (`Features/Account/AccountDeletionService`): `POST /api/account/delete` (`DeleteAccount`: the
  password, 400 on `Password` when wrong; `AuthAction.DeleteAccount`, failures counted; a POST, as a DELETE shouldn't
  carry a body) deletes the user's row with one `ExecuteDelete`, and the database cascades to everything linked to it
  (logins, so every device is logged out; exercises, routines, plans, sessions, the Strava connection and uploads), in
  one statement. Any table holding a user's data must cascade from the user: `AccountDeletionTests` finds every table
  the model links to `users` and fails until its rows are counted there. Strava is revoked first, best effort
  (`RevokeBeforeAccountDeletionAsync`: unlike a disconnect, a Strava that can't be reached, answers with an error or
  takes longer than `RevokeBeforeDeletionTimeLimit` (10 s) doesn't stop the deletion). The rate limiter's rows are
  keyed by the email, not the user, so the service removes them apart: `AuthRateLimiter.ForgetEmailAsync`, every
  action's. The endpoint then signs this browser out (its cookie); the log line carries the user ID only.
  `ExpiredDemoUsersJob` deletes each expired demo user through the same service.
- Demo accounts (`Features/Demo/`): `POST /api/auth/demo` (`CreateDemo`: the browser's `language` and IANA
  `timeZone`) creates a new demo user every time and logs it in (`ReplacesCurrentLogin`), rate limited per network
  (`AuthAction.CreateDemo`, every request counted, `AuthRateLimiter.StartForNetworkAsync`). `DemoAccountService` runs it
  in one transaction: `UserCreationService.CreateDemoAsync` (no password, so nobody can log in to it; a placeholder
  address `demo-<guid>@demo.invalid`, counted as verified; the template's display name; `User.DemoExpiresAt` 24 hours
  on, `User.IsDemo` its flag, not a column), then `DemoAccountBuilder.Build`, a pure function: the template's routines
  (made of starter exercises, by English name) and its plan (active), and one finished session per template day
  (`daysAgo`, `startTime` on the visitor's clock), done for the plan's routines in turn, every set logged at the
  target, marked as `PreSelectRules.Mark` would and moved on by `ProgressionRules.Apply`, so prefill and progression
  work from the visitor's first session. The template is `demo-template.json` (embedded; texts in every language,
  `DemoTemplate.Parse`); `DemoTemplateTests` checks it builds in every language and its routines and plan pass the
  requests' limits. A demo user can't change its email or password or delete itself: the `/api/account` group's
  `DemoUsersRejected` filter answers 403 (theme, language, display name, export and the rest work).
  `LoginCookieEvents` rejects an expired demo's login, so it ends on time though `ExpiredDemoUsersJob`
  (`expired-demo-users`) deletes it only at its next run. `SmtpEmailSender` skips any `.invalid` recipient (logged as
  skipped), so no path that emails an account by its address can send to a demo's.
- Auth rate limiting (`Features/Auth/AuthRateLimiter`): `StartAsync` stores an `AuthAttempt` (action, SHA-256 of
  the normalized email and of the client's network: IPv4 address or IPv6 /64) and then counts the email's and the
  network's attempts in the window, so attempts at once never get more than the limit through (`EmailLimit`,
  `NetworkLimit`, `Window`). Past either limit the attempt's row is removed and the endpoint answers 429 Problem
  Details with `Retry-After` (`AuthRateLimiter.TooManyAttempts`); `SucceededAsync` removes the email's rows for that
  action, `ForgetEmailAsync` (account deletion) every action's. `StartForNetworkAsync` starts an attempt at an action
  with no email (`CreateDemo`: `EmailHash` null, only `NetworkLimit` applies; a client without an address counts in one
  shared bucket). The rows left are the failures (`OldAuthAttemptsJob`
  deletes them once they leave the window). An endpoint starts the attempt before checking anything, so a blocked
  attempt never learns whether the password was right. The client's address comes from `X-Forwarded-For`
  (`UseForwardedHeaders`, first in the pipeline; every proxy trusted, as only Caddy reaches the API); API tests send
  that header, each test its own address.
- Scheduled jobs (`Infrastructure/Jobs/`): a job is a class implementing `IScheduledJob` (`RunAsync` deletes what is
  past its time as of the `TimeProvider`'s now and answers the row count; idempotent), registered by its feature with
  `AddScheduledJob<TJob>(name)`, the kebab-case name the CLI and the log use. `ScheduledJobsWorker` (hosted service)
  runs every job when the API starts and then daily (`PeriodicTimer`), each in its own scope; a failing job is logged
  and the others still run. Jobs: `ExpiredLoginsJob` (`expired-logins`), `OldAuthAttemptsJob` (`old-auth-attempts`),
  `ExpiredInvitesJob` (`expired-invites`), `UnverifiedAccountsJob` (`unverified-accounts`), `ExpiredDemoUsersJob`
  (`expired-demo-users`).
  Each has an API test that runs it through the CLI on a `FakeTimeProvider` set to the real time (a job deletes other
  tests' rows too, so its clock never moves ahead); `ScheduledJobsWorkerTests` checks the schedule with fake jobs.
- Language (`Features/Users/Language`, `en` / `pl` on the wire): the account's, set at creation (the CLI's
  `--language`, the invite's, or for open registration `RegisterRequest.language`, the browser's, English when left
  out) and changed through `PATCH /api/settings` (`SettingsResponse.language`). Every email and the Strava description
  use it; the starter exercises stay in the language they were copied in.
- OpenAPI enums: `NonNullEnumsTransformer` takes `null` out of the enums in the document's components, which the
  generator adds as soon as one property somewhere is nullable; a nullable property says so itself (`oneOf` with
  `null`).
- A user's own records are looked up by ID and user ID together (`ClaimsPrincipal.UserId()`, from the login cookie,
  without loading the user); another user's record is 404, never 403.
- What middleware adds to every endpoint is described in the document by `MiddlewareResponsesTransformer`: the client
  version header parameter and 426 on every operation, the CSRF guard's 403 and 415 on state-changing ones.
- Every route sits under `/api`, so the dev proxy and Caddy forward it to the API.
- Database names are snake_case (`EFCore.NamingConventions`); tables EF or Identity name explicitly get a snake_case
  name in `AppDbContext`. Migrations live in `Infrastructure/Persistence/Migrations`, are generated and never edited
  by hand.

## Commands

- `dotnet tool restore`: install the local tools (`dotnet-ef`) from `dotnet-tools.json`, once per clone.
- `docker compose -f ../deploy/compose.dev.yaml up -d --wait`: start the dev PostgreSQL and Mailpit (`down` stops
  them; the data stays in the `postgres-data` volume). Mailpit catches every email the API sends: read them on
  http://localhost:8025.
- `dotnet build`: build the solution (warnings fail it).
- `dotnet run --project src/Workouterr.Api`: run the API on `http://localhost:5080`.
- `dotnet run --project src/Workouterr.Api -- user create <email> [--language pl]`: create a user (verified, `en` by
  default) with the starter exercises in their language, in the database the API's configuration points at; asks for
  the password twice with hidden input, or reads one line from a pipe. Exit code 1 with Identity's messages when the
  email is taken or the password breaks the rules.
- `dotnet run --project src/Workouterr.Api -- invite create <email> [--language pl]`: invite someone to register (the
  link goes by email, to Mailpit in Development; `en` by default, also the new account's language). Exit code 1 when
  the address isn't one, already has an account, is being invited by another run at the same moment, or the email
  can't be sent.
- `dotnet run --project src/Workouterr.Api -- email test <address> [--language pl]`: send the test email through the
  configured SMTP server (Mailpit in Development). Exit code 1 with the reason when it can't be sent.
- `dotnet run --project src/Workouterr.Api -- job run <name>`: run one scheduled job now (`expired-logins`,
  `old-auth-attempts`, `expired-invites`, `unverified-accounts`, `expired-demo-users`); prints how many rows it
  deleted.
- `dotnet user-secrets set Strava:ClientId <id> --project src/Workouterr.Api` (and `Strava:ClientSecret`): the
  Strava app's credentials for local runs, kept outside the repository (Development reads user secrets). Without them
  the Settings card stays hidden. In the compose stack they come from `STRAVA_CLIENT_ID` and `STRAVA_CLIENT_SECRET` in
  `deploy/.env` (`Strava__ClientId`, `Strava__ClientSecret`; see `docs/server-setup.md`, Strava).
- `curl http://localhost:5080/api/health`: `{"status":"Healthy"}` (200), or Problem Details (503) when the database is
  down.
- `http://localhost:5080/api/doc`: Swagger UI over the live OpenAPI document (`/api/openapi/v1.json`), Development
  only.
- `dotnet ef migrations add <Name> --project src/Workouterr.Api --output-dir Infrastructure/Persistence/Migrations`:
  add a migration.
- `dotnet ef database update --project src/Workouterr.Api`: apply migrations to the dev database.
- `scripts/check-openapi.sh`: rebuild the API (`--no-incremental`) and fail if `contracts/openapi/workouterr.json`
  differs from the committed or staged one (run by the deploy script). A `dotnet build` that recompiles the API regenerates
  the document; commit it with the change.
- `scripts/check-vulnerable-packages.sh`: fail when a NuGet package, direct or transitive, has a known
  vulnerability (run by the deploy script and CI).
- `dotnet test`: run the domain and API tests (Docker must be running: API tests start their own PostgreSQL container).
- `dotnet format --verify-no-changes`: check formatting (run by the deploy script); `dotnet format` fixes it.
