# API

ASP.NET Core Minimal API on .NET 10. Run every command from `api/`.

**Feature notes**: the large features keep their own `CLAUDE.md` in their folder under `Features/` (`Sessions`,
`Strava`, `Activities`, `Garmin`, `Account`, `Email`, `Demo`); it loads when you read the folder's files. Read it yourself
before writing tests for the feature (tests live in `tests/`, outside the folder). The other features' notes are in
the Features section below.

- `src/Workouterr.Api`: the host (`Program.cs`) and two folders. `Features/<Feature>/` holds everything one feature owns
  (endpoints, requests and responses, entity, services). `Infrastructure/` holds what every feature shares
  (persistence, diagnostics, client version check, validation, OpenAPI transformers, JSON, CLI, scheduled jobs). A new
  feature gets its own folder under `Features/`; namespaces follow the folders.
- `src/Workouterr.Domain`: pure domain rules, no ASP.NET Core or EF Core references. `Progression/`:
  `ProgressionRules.Apply` (target + mark + strategy → next target). `Sessions/`: `PrefillRules.Find` (exercise,
  routine entry if any, finished sessions → target and the session exercise it comes from, or null),
  `PreSelectRules.Mark` (the routine entry's sets against the base → increase or keep) and `BaseRules.Find` (the target, or what the
  logged sets say instead; prefill moves it by the mark). `Plans/`:
  `RotationRules.Find` (a plan's entries, its removed entry IDs and the finished sessions' plan entries → the suggested
  entry and the entry each of its routines counts as). `Charts/`: `ChartRules.Points` (tracked metrics, the finished
  sessions' logged sets of one exercise (`Sessions/SessionSets`) → one point per session, oldest first) and
  `VolumeChartRules.Points` (the first and last day shown, one exercise's days with their sets → a point per day: its volume, the change since the
  first, its heaviest weight, the sets done with it and the reps of each, in the order it is given them), and `DistanceChartRules.Chart` (activities' metres by sport and
  date, a step, the first and last day shown, and today → a line per sport with the km of every week or month, 0 included, the total of them all, and the one of all the days shown; `Years`: rides' metres by
  date → the km of every calendar year), and `ChartYears.Of` (the first activity's date and today → the years to pick from); `Volume.Of` and `Change.PercentSince` are what the charts' rules share.
  `SessionsVolumeChartRules.Lines` (task 129; the days shown and the finished sessions of plans, with all their sets → a line per
  plan, a point per day with the weight lifted and its routines) uses `Volume.WeightLifted`, which skips a set without a weight
  or reps, where `Volume.Of`, for one WEIGHT_REPS exercise, throws.
  `TrendRules.Fit` (task 93; points at whole-number positions → the straight line's two ends, or null with fewer than three)
  gives them as fractions (`ExactValue`), so each is divided and rounded once; which points count and the rounding are each
  chart's own: `FtpRules.Trend`, `BodyChartRules.Trend` (the weight's), `DistanceChartRules.YearsTrend` and `SessionsVolumeChartRules.Trend`
  (task 130, of one plan's points, in whole kg), which take the
  points as shown. `Records/`:
  `RecordRules.Records` (the same input → the best record and the rep-max table, each record with the session that
  first set it). `Body/`: `BodyChartRules.Points` (the kind of line, its dated values in the order added → the Measures
  chart's points with their changes), `FtpRules.Points` (FTP results and body weights, both in the order added → a point
  per date with its watts and the W/kg of that date's weight), `BmiRules.Of` (the week's rounded average and the height → the
  BMI, its range and the normal weights at that height, or null), `Gender` and `BodyWeek` (the week's edges and rounded average, shared with the API's Weight
  card). `Recordings/`: `RecordingPointRules.Of` (a recording's
  samples, its pauses and the most points → the points to draw, per stretch between pauses; averaged above that many) and
  `RecordingAverageRules.Of` (the samples and the pauses → the average heart rate, power and cadence, each sample weighted by its
  time, zeros left out; task 135). `RecordedStretches` cuts the samples at the pauses for both. `Load/`: `TrainingLoadRules.Of` (one session or activity and the user's details → its load, a whole number) and
  `FitnessRules.Points` (the first and last day shown and the whole history's dated loads → a point per day with the load, fitness,
  fatigue and form). The TypeScript `domain` library repeats
  pre-select (the session screen marks each exercise as it is logged), so that rule changes in both; progression,
  prefill, rotation, charts, records and the body rules are C# only (the browser gets their answers from the API).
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
  adds the logged-in user's `UserId` to every line of a request; never log an email, a note, a workout value or a body detail.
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
  → the items' `minimum` / `maximum`, `EmailAddressAttribute` → a `pattern` with the attribute's own rule). A
  device's time zone is checked by `IanaTimeZones.IsKnown` (`Infrastructure/Validation/`) in the request's `Validate`. Limits that only the request checks are constants on the request type; the
  entity keeps only what its columns need. A body or parameter that can't be bound is a 400 Problem Details in every
  environment (`BadRequestExceptionHandler` answers Development's `BadHttpRequestException`).
- Query binding parses enums by their C# names, so an enum in the query string is bound as a string and read with
  `WireNames.TryParse`; an operation transformer on the endpoint shows the enum in the document.
- Exercise link: `Exercise.StravaExerciseType` (nullable) must be a type `StravaExerciseTypes.IsKnown` accepts
  (`ExerciseRequest.Validate`, which gets the service from the `ValidationContext`). It was added to the request after
  the other fields, so it is an `init` property, not a constructor parameter: the JSON reader sets it only when the
  body has the field, and `HasStravaExerciseType` tells a field left out (update keeps the stored link, so an older
  client never clears it) from `null` (unlinks). A later optional field that update must keep follows the same
  pattern, unless null isn't a value of its own: then a nullable constructor parameter is enough, and null means keep
  (`ShowInProgress`).
- Every account is created by `UserCreationService` (the CLI and demo accounts), verified: the user and a copy of the
  starter exercises (`Features/Exercises/starter-exercises.json`, embedded; English and Polish texts) in one
  transaction, or in the caller's when one is open. There is no registration (removed in task 60); an account
  accepts the terms in the app after login (`AcceptTerms`, `Features/Account/CLAUDE.md`), which stores
  `AcceptedTermsVersion` and `TermsAcceptedAt`. The password rule is
  `User.PasswordMinLength`, shared by Identity's options and every request that sets a password.
  `StarterExercisesTests` checks the file against `ExerciseRequest`'s limits in every language; every entry has a
  known `stravaExerciseType`, so new accounts start linked.
- Language (`Features/Users/Language`, `en` / `pl` on the wire): the account's, set at creation (the CLI's
  `--language`, English when left out; a demo's, from its dialog) and changed through `PATCH /api/settings`
  (`SettingsResponse.language`). Every email and the Strava description use it; the starter exercises stay in the
  language they were copied in.
- Any table holding a user's data must cascade from the user: account deletion is one `ExecuteDelete` of the user's
  row, and `AccountDeletionTests` fails until the new table's rows are counted there.
- An endpoint whose answer must not show whether it sent an email queues it (`EmailQueue`) instead of sending it.
- Scheduled jobs (`Infrastructure/Jobs/`): a job is a class implementing `IScheduledJob` (`RunAsync` deletes what is
  past its time as of the `TimeProvider`'s now and answers the row count; idempotent), registered by its feature with
  `AddScheduledJob<TJob>(name)`, the kebab-case name the CLI and the log use. `ScheduledJobsWorker` (hosted service)
  runs every job when the API starts and then daily (`PeriodicTimer`), each in its own scope; a failing job is logged
  and the others still run. Jobs: `ExpiredLoginsJob` (`expired-logins`), `OldAuthAttemptsJob` (`old-auth-attempts`),
  `ExpiredDemoUsersJob` (`expired-demo-users`).
  Each has an API test that runs it through the CLI on a `FakeTimeProvider` set to the real time (a job deletes other
  tests' rows too, so its clock never moves ahead); `ScheduledJobsWorkerTests` checks the schedule with fake jobs.
- OpenAPI enums: `NonNullEnumsTransformer` takes `null` out of the enums in the document's components, which the
  generator adds as soon as one property somewhere is nullable; a nullable property says so itself (`oneOf` with
  `null`).
- A user's own records are looked up by ID and user ID together (`ClaimsPrincipal.UserId()`, from the login cookie,
  without loading the user); another user's record is 404, never 403.
- What middleware adds to every endpoint is described in the document by `MiddlewareResponsesTransformer`: the client
  version header parameter and 426 on every operation, the CSRF guard's 403 and 415 on state-changing ones.
- CSRF guard (`Features/Auth/CsrfGuard`): a state-changing request needs the app's own Origin and, with a body, JSON.
  An endpoint that takes a file carries `AcceptsMultipartForm` metadata, which lets `multipart/form-data` through
  there only (the Origin is still checked; `UseRouting` runs first, so the guard sees the endpoint), and
  `.DisableAntiforgery()`. A read that answers 403 for a reason of its own (the archive's demo rule) is named in
  `OpenApiDocumentTests.ReadsWithTheirOwn403`.
- Every route sits under `/api`, so the dev proxy and Caddy forward it to the API.
- Database names are snake_case (`EFCore.NamingConventions`); tables EF or Identity name explicitly get a snake_case
  name in `AppDbContext`. Migrations live in `Infrastructure/Persistence/Migrations`, are generated and never edited
  by hand, except where the generated one would corrupt data (`ReplaceNeckWithChest`: EF had guessed a rename).

## Features

- Routines (`Features/Routines/`): create and update send the whole routine, its entries in order, so reordering is
  an update. An entry with an ID keeps its row (and history), one without is new, a stored entry left out is
  soft-deleted (`IsRemoved`) and can't come back. Rules that need the database (the entry belongs to the routine,
  its exercise is the user's, unchanged, not archived when new, has a rep ladder exactly when it tracks
  WEIGHT_REPS and a time ladder (`TimeLadder`, whole seconds, 1 s – 1 h a rung) exactly when it tracks WEIGHT_TIME)
  are checked in `RoutineEndpoints.ValidateAndApplyAsync`, keyed like request validation (`Entries[2].RepLadder`).
  Both ladders have the same request limits (1–10 rungs, strictly ascending). Which values a set and a target hold
  per metric combination is `TrackedMetricsExtensions` (`TracksWeight`, `TracksReps`, `TracksTime`, in the domain; `WeightPairedValue`: the reps or time a weight goes with). The rule that an active routine never holds an archived exercise (`project-scope.md`,
  Routines) answers 409 `ExerciseInRoutinesProblem` to archiving an exercise and 409
  `RoutineWithArchivedExercisesProblem` to restoring a routine. `SendToStrava` (task 132) is optional in the request and
  the answer; null or missing keeps what is stored. Only `StravaUploadOutbox` reads it, when a session is finished.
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
- Progress (`Features/Progress/`): `GET /api/progress/exercises/{exerciseId}` (`GetExerciseProgress`) answers the
  exercise's tracked metrics, its chart points (`ChartRules.Points` over the finished sessions' logged sets of it,
  every routine, swaps and extras included) and its records (`RecordRules.Records` over the same sets), each point
  and record with its session's ID, start and time zone. `GET /api/progress/records` (`ListPersonalRecords`) answers
  the best record of every exercise that has one, in no order (the client sorts by name). Both are worked out on every
  call, so a history edit shows at once. Archived exercises too; another user's exercise is 404. The app stopped using
  the first at task 74 and the second at task 76, like the period `ALL` of every chart but the FTP's; they stay for older clients.
  `GET /api/progress/volumes?today=&period=` (`GetVolumeChart`) answers a line for every exercise with
  `Exercise.ShowInProgress` on, archived or without a point in the period too: its name and
  `VolumeChartRules.Points` over the finished sessions from the period's first Monday. A session counts on its own local
  date, worked out in .NET (`Sessions/SessionDates`, which the history shares); SQL only narrows by UTC, a day wider
  (`StartedAround`, which both volume charts use).
  The rule keeps the order it is given, so the endpoint gives it the order done: by the session's start, then the places of the
  exercise and the set in it (task 103).
  `GET /api/progress/session-volumes?today=&period=` (`GetSessionsVolumeChart`, task 129) answers a line for every plan with a
  session in the days shown (`SessionsVolumeChartRules.Lines`). The plan is found through the session's `PlanEntryId`, removed
  entries included, and has its name now; the routine has its name then. A point's `weightLifted` must stay equal to the history's
  and the session's own, which a test holds. `hasSessions` (any plan session that ever lifted something) tells the card whether
  to be there; it is a query of its own, asked only without a line. Each line has its `trend` (task 130), null with fewer than
  three points; it can end below 0, and is optional in the document. The browser filters the plans, so there is no parameter for it.
  `GET /api/progress/distances/bike` and `/on-foot` (`GetBikeDistanceChart`, `GetOnFootDistanceChart`; one handler,
  `DistanceChartEndpoints`) answer a line for every sport of the chart with a distance ever, and `step`, whether the
  points are weeks or months. `BikeLines` and `OnFootSports.ChartLines` (`Features/Activities/`)
  are the one place that puts a sport type on a line. The answer
  sends `totals`, all rides together, for the bike chart only (null on foot); like a volume point's `topWeight` and
  `topWeightSets` (and `topWeightReps`, task 103), it is optional in the document, as it was added at task 76. So is
  `totalKilometers` (task 106), all rides in all the weeks or months shown: null on foot and without a ride in them. The query
  reads the whole history of those sports in every period, as the legend and the first point need it; the rule cuts the
  period. `today` is held to `LatestDate.OnEarth`, silently: with a point for every month up to it, the year 9999 would
  answer megabytes. `GET /api/progress/distances/bike/years?today=` (`GetBikeYears`, task 87) answers the km of all the
  same rides in every calendar year (`DistanceChartRules.Years`), empty without any. It is an address of its own, not a
  `YEAR` step: an open tab's zod schema refuses a `step` it doesn't know. Its `trend` (task 93) is of the years before the
  current one, null without one, and can end below 0; optional in the document, like the trends of the body charts.
  `GET /api/progress/fitness?today=&period=` (`GetFitnessChart`, `FitnessChartEndpoint`, task 91) reads every finished
  session and stored activity, whatever the period, as each day follows from all before it, and answers a point per day
  with the day's trainings by start time. `hasRestingHeartRate` tells the card whether to ask for one.
  `LatestDate.NoLaterThanOnEarth` keeps a `today` far ahead from making days without end.
  Since task 92 these charts take a `year` in place of the `period` (Charts over a period). The rules cut the days shown.
  The distance rule also gets today, as its lines name every sport done up to then, whichever year is shown.
  `GET /api/progress/years?today=` (`GetProgressYears`) answers the years to pick from, from the earliest finished session or
  stored activity. It reads every session's start and zone, as the first by UTC isn't always the first by its own date.
  `GET /api/progress/year-summary?today=` (`GetYearSummary`, `YearSummaryEndpoint`, task 99) answers the start page's "This
  year" card, already rounded. PostgreSQL adds the activities up by sport type (only values above 0) and C# rounds;
  sessions are counted in C#, by `SessionDates`. The rides are `BikeLines` and the kilometres `DistanceChartRules.Kilometers`,
  as on the yearly chart, so the two always agree. An optional `year` (task 110) asks for an earlier year, read by
  `ChartRange.TryReadYear`, the charts' own check; without it, the year of `today`.
- Shown in progress (`Exercise.ShowInProgress`, WEIGHT_REPS only): `ExerciseEndpoints` refuses turning on one more than
  `Exercise.MaxShownInProgress`, archived ones counted, with a 400 keyed `ShowInProgress` that carries the limit as
  `maxShownInProgress`. Only turning it on is checked, so a user over the limit (two saves at once) can still save.
- Charts over a period (`Infrastructure/Charts/`): `ChartPeriod` with the day it reaches back to and its first Monday, its 400 and `DescribePeriod`,
  which documents the query parameter as the enum. The Measures chart keeps the schema name it was published with,
  `BodyChartPeriod`; a new chart uses `ChartPeriod`. `ChartRange` (task 92) reads a Progress chart's `period` or `year`,
  exactly one of them, and is the one place that says which days either means: a period starts on a Monday, a year on its
  first day. Both are bound as text, so a wrong one is a 400 that names it; `DescribeYear` documents the year as a whole number.
- Body measures (`Features/Body/`, `/api/body`, demos included): `BodyWeight` and `BodyMeasures`, each with a calendar
  `Date` (`DateOnly`, no time zone) and `AddedAt`, which orders the lists and decides between two entries of one date.
  `GET /api/body?today=` (`GetBodyOverview`) answers the whole page; `today` is the device's date, which the API can't
  know. The shown week is the week of the latest weight up to `today`'s Sunday, so "this week" and "the last week with a
  weight" are one rule; `BodyWeightWeek` holds the calculation (pure), on the domain's
  `BodyWeek`. `GET /api/body/chart?today=&period=` (`GetBodyChart`) answers the chart's five lines
  (`BodyChartRules.Points`): entries from the Monday of the week 3 months or a year back (`ChartPeriods.FirstMondayOf`) to the current
  Sunday, read in the order they were added, which the rule needs, and `weightTrend` (task 93), whose ends are points like the
  line's, or null; the FTP chart's `trend` is the same in W/kg. A POST refuses a date only when it is in the
  future everywhere on Earth (`LatestDate.OnEarth`, UTC+14); the app's form refuses one after the device's today. The limits are `double`
  constants: with `int` ones `Range` rounds the value to a whole number first and lets 19.99 through as 20. `WeightKg` is
  nullable with `[Required]`, so a missing one is a 400 that names the field.
  FTP (task 78, `FtpEndpoints`, `/api/body/ftp`): `FtpResult`, whole watts, the third kind of entry. The overview's
  `latestFtp` and `recentFtp` are optional in the document, as they were added later. `GET /api/body/ftp/chart`
  (`GetFtpChart`) and the tile both ask `FtpRules.Points`, with the weighings of the results' own dates, so they can't
  disagree. The date is the only link between a result and its weighing (task 83): no column holds one. `POST /ftp` takes
  an optional `weightKg` and adds the weighing in the same `SaveChangesAsync`, unless the date's last added one has that
  weight. `GET /weights?date=` (`GetBodyWeightOfDate`) answers a date's weight for the form, null (not 404) without one.
  The overview's `recentWeights` carry `ftpResults`, the results that go with a date's only weighing, and
  `DELETE /weights/{id}?ftpResultIds=` deletes those named, in one transaction, only when no weighing is left on the date:
  named by ID, so a result the user wasn't told about is never deleted.
  BMI (task 88): the overview's `bmi` is `BmiRules.Of` the `weightWeek`'s average and `User.HeightCm`; `hasHeight` says which
  of the two is missing. Both are optional in the document. So is the BMI's `normalWeight` (task 105): the lightest and the
  heaviest normal weight and `distanceKg`, never negative, as the range says which way. `lastMeasures` stays for older clients.
- Settings (`Features/Settings/`): `PATCH /api/settings` leaves a missing or null field as it is. The height, gender, year
  of birth and two heart rates (task 91), columns of the user's row, have an endpoint of their own, `PATCH /api/settings/body-details`
  (`UpdateBodyDetails`, task 88), where null clears one and a missing one stays (`Has…` flags, as on `StravaExerciseType`).
  The latest year of birth moves with the date, so `UpdateBodyDetailsRequest.Validate` checks it (`LatestDate`), and the
  document doesn't have it: the web repeats the age of 16. All five are in `SettingsResponse`, and so in the export.
- Export (`Features/Export/`): `GET /api/export` (`ExportData`) answers `workouterr-export.zip`, `no-store`, streamed
  into the response as it is compressed (`ZipArchive.CreateAsync`; the account is read and the sessions' time zones
  looked up first, so a failure is still a 500 Problem Details). `workouterr-export.json` is `DataExport`: a format version (`CurrentFormatVersion`; raised only
  by a change that isn't backward compatible), the email, the settings and every exercise, routine, plan and session
  (the one in progress too) in the types their endpoints answer with, and the stored activities (`activities`,
  `ActivityResponse`, each with its source, oldest first; optional, added to format 1), like the body weights and
  measures and FTP results (`bodyWeights`, `bodyMeasures`, `ftpResults`, by date). `DataExportSchemaTransformer` adds it to the
  document's components, its properties pointing at those types' components. `sets.csv` (`SetsCsv`): one row per
  logged set, RFC 4180, UTF-8 without a BOM, invariant numbers (a weight keeps its stored places, `62.50`) and times
  on the session's own clock with its offset. .NET 10's async ZIP still writes synchronously when an entry closes, so
  the endpoint sets `AllowSynchronousIO` for its own request. `ExportEndpointTests` unzips an export and checks both
  files.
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
- `dotnet run --project src/Workouterr.Api -- email test <address> [--language pl]`: send the test email through the
  configured SMTP server (Mailpit in Development). Exit code 1 with the reason when it can't be sent.
- `dotnet run --project src/Workouterr.Api -- job run <name>`: run one scheduled job now (`expired-logins`,
  `old-auth-attempts`, `expired-demo-users`); prints how many rows it deleted.
- `dotnet run --project src/Workouterr.Api -- garmin connect <email>`: connect the owner's account to Garmin, or replace
  its API key; asks for the key with hidden input, or reads one line from a pipe. `garmin disconnect <email>
  [--delete-activities]` deletes the key, and everything stored from Garmin when asked. `garmin earlier-recordings <email>
  [--dry-run]` finds the Strava archive's activities in Garmin, so that the API downloads their recordings, and prints the
  counts; `--dry-run` stores nothing. Exit code 1 with the reason.
  On a Mac, set `DOTNET_SYSTEM_NET_SECURITY_USENETWORKFRAMEWORK=1` for it and for the API, or Garmin can't be reached:
  it accepts only TLS 1.3, which .NET on macOS leaves off by default.
- Command mode (`CommandLineInterface.IsCommand`): any first argument that is a word, not an option, runs the CLI
  instead of the API, so an unknown or removed command exits 1 ("unrecognized command") rather than starting a server.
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
