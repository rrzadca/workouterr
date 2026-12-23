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
  work from the visitor's first session. Its activities (task 70: rides, runs and walks, dated like the sessions) carry
  `STRAVA_ARCHIVE` and the source IDs `demo-1`, `demo-2`, …; the template holds the sport type, and
  `StravaSportTypes.NameOf` gives the sport's name, so a new sport there needs its Polish name in
  `strava-sport-types.json`. Sessions and activities repeat every 7 days, so each full week has days with a session,
  with an activity, with both and with neither: a test holds it. Its body weights and measures (task 71) are dated the
  same way, each stored as if added on its own day: twelve weeks, for the Measures chart (task 72); every full week has
  three weights and one set of measures. `progressExercises` (task 74) names the starter exercises on the volume chart,
  two of each routine (its activities are on the distance charts, task 75, with the first ride and the first run each
  alone in their week); the builder refuses an unknown one or one without a volume. The template is
  `demo-template.json` (embedded; texts in every language, `DemoTemplate.Parse`); `DemoTemplateTests` checks it builds
  in every language and its routines, plan, weights and measures pass the requests' limits. A demo user can't change its
  email or password or delete itself: the `/api/account` group's `DemoUsersRejected` filter answers 403 (theme,
  language, display name, export and the rest work). `LoginCookieEvents` rejects an expired demo's login, so it ends on
  time though `ExpiredDemoUsersJob` (`expired-demo-users`) deletes it only at its next run. `SmtpEmailSender` skips any
  `.invalid` recipient (logged as skipped), so no path that emails an account by its address can send to a demo's.
