# Demo accounts

Loaded when you work on this folder. The conventions every feature shares are in `api/CLAUDE.md`.

- Demo accounts (`Features/Demo/`): `POST /api/auth/demo` (`CreateDemo`: the browser's `language` and IANA
  `timeZone`) creates a new demo user every time and logs it in (`ReplacesCurrentLogin`), rate limited per network
  (`AuthAction.CreateDemo`, every request counted, `AuthRateLimiter.StartForNetworkAsync`). `DemoAccountService` runs it
  in one transaction: `UserCreationService.CreateDemoAsync` (no password, so nobody can log in to it; a placeholder
  address `demo-<guid>@demo.invalid`, counted as verified; the template's display name; `User.DemoExpiresAt` 24 hours
  on, `User.IsDemo` its flag, not a column), then `DemoAccountBuilder.Build`, a pure function: the template's routines
  (made of starter exercises, by English name) and its plan (active), and one finished session per template day
  (`daysAgo`, `startTime` on the visitor's clock), done for the plan's routines in turn, every set logged at the
  target, marked as `PreSelectRules.Mark` would and moved on by `ProgressionRules.Apply`, so prefill and progression
  work from the visitor's first session. Its activities (task 70: rides, runs and walks, dated like the sessions; a run or
  a walk has steps, task 100) carry
  `STRAVA_ARCHIVE` and the source IDs `demo-1`, `demo-2`, …; the template holds the sport type, and
  `StravaSportTypes.NameOf` gives the sport's name, so a new sport there needs its Polish name in
  `strava-sport-types.json`. Sessions and activities repeat every 7 days, so each full week of the last four has days with a session,
  with an activity, with both and with neither: a test holds it. Its body weights and measures (task 71) are dated the
  same way, each stored as if added on its own day: twelve weeks, for the Measures chart (task 72); every full week has
  three weights and one set of measures. Its four FTP results (task 78) go back 340 days, each with a weighing
  on its date, which its W/kg needs (task 83): three of those are older than the twelve weeks. `bodyDetails` (task 88) go on the user's row, so a
  demo has a BMI; the two heart rates (task 91) make the loads of its activities. A walk 386 days ago, before any 1-year
  period starts, gives the fitness chart a point for every day of both periods. The activities go back about a year (task 78), so the distance charts are full at both periods: on any creation
  day, each of the eleven full months before has a ride, a run and a walk, and each full week of the last twelve a ride
  and a run; a test tries every day of a leap year and a common one. `progressExercises` (task 74) names the starter exercises on the exercises volume chart,
  two of each routine; the builder refuses an unknown one or one without a volume. The template is
  `demo-template.json` (embedded; texts in every language, `DemoTemplate.Parse`); `DemoTemplateTests` checks it builds
  in every language and its routines, plan, weights, measures, FTP results and body details pass the requests' limits. A demo user can't change its
  email or password or delete itself: the `/api/account` group's `DemoUsersRejected` filter answers 403 (theme,
  language, display name, export and the rest work). `LoginCookieEvents` rejects an expired demo's login, so it ends on
  time though `ExpiredDemoUsersJob` (`expired-demo-users`) deletes it only at its next run. `SmtpEmailSender` skips any
  `.invalid` recipient (logged as skipped), so no path that emails an account by its address can send to a demo's.
