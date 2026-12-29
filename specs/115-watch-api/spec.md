---
task: 115
status: approved
---

# 115. Watch login and endpoints

## Why

The owner wants to train with only the epix 2 on the wrist: start the upcoming session, mark sets done, see the rest timer,
save the session (2026-12-28). The watch app is task 116; this task gives it an API it can log in to and use over a phone
connection that comes and goes.

A throwaway app on the owner's epix 2 tested the connection first (2026-12-29):

- The watch reaches `https://workouterr.app` through the phone and reads its JSON.
- An `Authorization` header and a JSON body arrive unchanged (shown by a public echo service, with a made-up token).
- With Garmin Connect closed on the iPhone, the watch app has no connection.
- Not tested: Garmin Connect in the background with the phone locked. So the API assumes the connection is often lost.

## Today

- **Login**: the browser's cookie is the only way in (`AuthServices`). Each request checks the login in the database.
- **CSRF guard** (`CsrfGuard`): every POST, PUT, PATCH and DELETE must carry the app's own `Origin`, which only a browser sends. It
  runs before the login is checked. A watch's request would be a 403.
- **Upcoming session**: the browser puts it together from the active plan's rotation and `GET /api/sessions/start/{routineId}`.
- **Saving**: `PUT /api/sessions/{id}` takes the whole session, with IDs the client makes and the version it is based on. An older
  version is a 409.
- **The mark for next session** is pre-selected in the browser as sets are logged. The same rule exists in C#
  (`PreSelectRules`), but no endpoint calls it: a session saved without the browser keeps every target where it is.
- **Rest times** aren't in a saved session: the browser reads them from the routine.
- **Finishing** also queues the Strava upload, when the user has that on.
- **Time zone**: a session stores an IANA name (`Europe/Warsaw`), which the browser knows. The watch only knows its offset from
  UTC.

## Behaviour

**Logging in**

- The watch sends its own token with every request. The token opens the watch endpoints and nothing else, and the browser's
  login doesn't open the watch endpoints.
- A missing, wrong, replaced or revoked token is a 401.
- The owner makes the token on the Mac (`openssl rand -hex 32`) and gives it to the server: `watch token <email>
[--time-zone Europe/Warsaw]` reads it from the terminal, never prints it, and ends the one before. `watch revoke <email>`
  ends it. It lasts until then; a password change doesn't end it.

**Starting**

- The watch asks what is up. The answer is one of: the session in progress, the active plan's upcoming routine, or "no active
  plan".
- Starting creates the session the plan suggests, with the targets the browser would show, and answers with all of it. From
  then on the watch needs no connection until it sends sets.
- The session's time zone is the one stored with the token.
- An exercise without a target (never done before) is marked as such: its sets can't be logged from the watch, only on the
  iPad.
- When a session is already in progress, starting answers with that one. So a start sent twice makes one session.

**Logging**

- The watch sends which sets were done and when: one, or several that waited for the connection. It never sends weights, reps
  or times: a set is logged at the values the server holds for it (its target, or what the iPad changed it to).
- A set that is already logged stays as it is, so a repeated request changes nothing.
- The mark for next session follows the logged sets, as in the browser. A mark picked by the user on the iPad stays.
- The answer is the session as it is now, so the watch sees what the iPad changed.
- Sets that arrive after the iPad finished the session are still logged, and the mark follows them.
- A logged set can't be taken back from the watch.

**Finishing**

- The same request can carry a finish time. The sets in it are logged first, then the session is finished, all or nothing.
- Sets not logged are ignored, as when finishing in the browser. The Strava upload is queued as usual.
- Finishing a finished session changes nothing: the first finish time stays.
- A session discarded on the iPad meanwhile is a 404, and is never brought back.

## Acceptance criteria

Token:

- **AC-1** Given a valid token, then the watch endpoints answer; given none, a wrong, a replaced or a revoked one, then 401.
  _(API test)_
- **AC-2** Given a valid token and no cookie, then the other endpoints (sessions, settings, export, account) are 401; given a
  valid cookie and no token, then the watch endpoints are 401. _(API test)_
- **AC-3** Given a watch request without `Origin`, then the CSRF guard lets it through; given any other state-changing request
  without `Origin`, with a token too, then still 403. _(API test)_
- **AC-4** Then the database holds only the token's hash; and no token, exercise name or workout value is in the logs, whose lines
  carry the user's ID. _(API test)_
- **AC-5** Given the token's command run for an account, then the token it read works and isn't in its output; run again with another,
  the old one stops working; revoked, none works; given an unknown email, a demo account or a token that isn't 64 hex
  characters, then exit code 1 and the reason. _(API test)_
- **AC-6** Given a deleted account, then its token is gone; given a changed password, then the token still works. _(API test)_
- **AC-21** Given the token's command with a time zone, then a session started with the token has it, `Europe/Warsaw` without one;
  given an unknown time zone, then exit code 1 and the old token still works. _(API test)_

Starting:

- **AC-7** Given an active plan, then the upcoming routine is the rotation's, and its exercises, targets, numbers of sets and rest
  times are those of `GET /api/sessions/start/{routineId}`. _(API test)_
- **AC-8** Given no active plan and no session in progress, then the answer says so, as a JSON object with status 200; starting is
  a 409 and stores nothing. _(API test)_
- **AC-9** Given a start, then the stored session has the plan entry, plan name, time zone, targets and unlogged sets that the browser's
  start would store. _(API test)_
- **AC-10** Given a session in progress, or two starts at the same moment, then there is one session and both answers hold it.
  _(API test)_

- **AC-22** Given an exercise without a target, then the answers mark it; given its sets sent as done, then they stay unlogged
  and the others in the request are logged. _(API test)_

Logging and finishing:

- **AC-11** Given one set, or several, then each is logged at its stored values with the time sent, for every kind of
  tracked metrics. _(API test)_
- **AC-12** Given the same request twice, then the second changes nothing, the version included. _(API test)_
- **AC-13** Given the iPad saved a change to other sets meanwhile, then the watch's sets are logged and the iPad's changes stay;
  given both saving at the same moment, the same. _(API test)_
- **AC-14** Given an iPad still holding the older version, when it saves, then it gets the 409 it gets today. _(API test)_
- **AC-15** Given every one of the routine's sets logged by the watch, then the mark is increase and the next session's target
  moves up; given one fewer, then it is keep; given a mark the user picked, then it stays. _(API test)_
- **AC-16** Given a finish time with the last sets, then the sets are logged and the session is finished, and one Strava upload is
  queued; sent again, nothing changes. A finish before the start is a 400. _(API test)_
- **AC-17** Given a discarded session or another user's, then 404 and nothing is stored. _(API test)_
- **AC-18** Given a set ID the session doesn't have (removed on the iPad), then it is ignored and the others are saved.
  _(API test)_
- **AC-23** Given a session finished on the iPad, when sets that weren't logged arrive, then they are logged, the mark follows, the finish
  time stays and no second Strava upload is queued. _(API test)_
- **AC-19** The API's document only gains the watch endpoints and their types, and the generated client is up to date.
  _(contract check)_
- **AC-20** On production, the owner makes a token and reads the upcoming session with `curl`. _(manual: needs the real server;
  the watch itself comes in task 116)_

## Out of scope

- The watch app, its screens and its queue of unsent sets (task 116).
- Changing reps or weight, notes, picking a mark, adding, swapping or skipping exercises, and discarding a session: on the iPad.
- Choosing another routine than the upcoming one.
- Live updates on an iPad with the same session open: it learns of the watch's sets on its next save (a 409) or a reload.
- Watches of other users.

## Decisions

From the owner (2026-12-28):

- A set is logged at its target values; missed reps are corrected later on the iPad.

Found while writing, with no choice left:

- **Endpoints of the watch's own**, not `PUT /api/sessions/{id}`: that one needs the whole session sent back, version included, and
  would hand a conflict to a watch that can't resolve one.
- **The server makes the session's IDs**, as the watch has no use for its own: a repeated start finds the session in progress.
- **The server applies the C# pre-select rule**: without it, a session done on the watch would never move a target up. A stored
  mark that differs from pre-select counts as picked, the rule the browser follows after a reload.
- **Every successful answer is a JSON object with status 200**, never an empty 204: Garmin's `makeWebRequest` can report an empty body as
  an error when it expects JSON.
- **The token is 32 random bytes and stored as a SHA-256 hash.** Nobody can guess it, so it needs neither a slow password hash nor
  a rate limit.
- **The CSRF guard is skipped by the watch endpoints only.** It protects against a browser sending the login cookie by itself; these
  endpoints ignore the cookie, and no browser adds the token by itself.

From the owner's answers (2026-12-29), all as recommended:

- Q1: a command on the server makes and revokes the token, which is built into the watch app. Rejected: a card in Settings, and a
  code typed on the watch, both more to build and to protect while only the owner has a watch. A code can be added later without
  changing the watch endpoints.
- Q2: the token lasts until it is replaced or revoked. Rejected: one year, which would stop the app at the gym one day; the
  token can only read the upcoming session, log sets and finish.
- Q3: the time zone is stored with the token, `Europe/Warsaw` by default. Rejected: the last session's, which an account
  without sessions lacks. A session done abroad is dated in the token's time zone.
- Q4: an exercise without a target can't be logged from the watch. Rejected: entering values on the watch.
- Q5: no undo through the API; a mistake is corrected on the iPad. Task 116 may hold the latest set for a few seconds before
  sending it.
- Q6: sets that arrive after the session was finished are logged. Rejected: refusing them, which loses sets that were done. A Strava
  upload already sent keeps the old number of sets.

From the owner, with the plan (2026-12-29):

- The token's command reads a token made on the Mac instead of printing one: on the server, whatever a command prints stays in the
  journal for 14 days, which would break AC-4.

## Open questions

None.

## Scope changes

To `project-scope.md`, when built:

- **A new section, Garmin watch**, after Garmin: the token, the three things the watch can do, sets at their target values, and the
  decisions above.
- **Session tracking**: the API pre-selects the mark for sets logged on the watch.
- **Non-functional requirements → Online only, one device at a time**: the watch's sets are merged by set, so a session may be
  started on the watch and corrected on the iPad.
- **Tech stack**: a second way to log in, for the watch endpoints only.

And elsewhere: `api/CLAUDE.md` (the commands), a `CLAUDE.md` for the watch feature, `docs/server-setup.md` (making and
revoking a token). Task 115 in `implementation-plan.md` loses the Settings card and its component tests.
