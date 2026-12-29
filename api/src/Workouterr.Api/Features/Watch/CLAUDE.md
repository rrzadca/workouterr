# Watch

Loaded when you work on this folder. The conventions every feature shares are in `api/CLAUDE.md`; saving a session is
`Features/Sessions/` (`SessionSaver`). Product rules: `project-scope.md`, Garmin watch. The watch app is task 116.

- **Login**: `WatchTokenHandler`, an authentication scheme of its own (`Authorization: Bearer`), never the default one.
  `RequireWatchToken()` (`WatchServices`) puts on the group everything that belongs together: the policy naming that
  scheme alone (so the cookie doesn't open these endpoints, nor the token any other), `IgnoresLoginCookie` (the CSRF
  guard then needs no Origin; JSON still is needed), and `UserLogScope` as an endpoint filter, as the middleware of that
  name runs before authorization, which is what reads the token. A new watch endpoint goes in the group.
- **Token**: `WatchToken` (key: the user's ID) holds the SHA-256 of the 32 bytes and the time zone for new sessions,
  which the handler puts in a claim. `WatchTokenService` sets and revokes it for the CLI
  (`Infrastructure/Cli/WatchCommands`), a process of its own. The command reads the token and never prints one: the
  server's journal keeps its output. A password change doesn't end it.
- **Endpoints** (`WatchEndpoints`): `GET /api/watch/session` (`GetWatchStatus`), `POST /api/watch/session`
  (`StartWatchSession`), `POST /api/watch/sessions/{id}/progress` (`SaveWatchProgress`). Every success is a 200 with a
  JSON object, "no active plan" too: Garmin's `makeWebRequest` can take an empty 204 for an error. The answers hold only
  what the watch shows, as its memory is small. The document gives the two POSTs the guard's 403 like every POST.
- **Starting** builds the request the browser would, from the same data (`PlanEndpoints.FindActivePlanAsync`,
  `SessionStartEndpoint.FindStartAsync`), with IDs made here. Two starts at once: the loser gets the saver's
  `AnotherInProgress`, whose session is its answer.
- **Progress** (`WatchProgress.Apply`, pure) turns the stored session and the sets done into a whole-session save, so
  validation, the version and the Strava upload are the saver's. A stale version (the iPad saved in between, or the
  request came twice) starts over from what is stored, five times at most, then 409. Clear the change tracker before each
  try: a refused save leaves its changes in it. The saver doesn't run the request types' own `Validate`, so the finish
  time is checked here.
- **Mark**: `PreSelectRules` before and after the sets. A stored mark that isn't the pre-selected one before was picked,
  and stays (the browser's `chosenMarksOf`); so does one whose entry is no longer in the routine.
- Tests: `WatchGym` is a user with an iPad and a watch. Tests of the Strava upload are in `StravaUploadTests`, the only
  class that makes upload rows.
