---
spec: spec.md
status: approved
---

# Plan: 115. Watch login and endpoints

## Approach

- **Token login** is a second ASP.NET Core authentication scheme, `WatchToken`, beside the cookie. The watch endpoints name it in their policy; every other endpoint keeps the cookie. Neither opens the other's.
- **Saving reuses today's code.** The watch endpoints build the same whole-session request the browser sends, so validation, the one-session rule and the Strava upload stay in one place.
- **Merging**: read the session, mark the sets, save. If the iPad saved in between, read again and retry, a few times at most.
- Rejected: updating set rows directly. Shorter, but it would skip the version, so an iPad could overwrite the watch's sets unseen.

## Changes

- **Database**: new table `watch_tokens`, one row per user: token hash (unique), time zone, created at. Deleted with the user. Existing rows aren't touched.
- **Sessions**: move the save out of `SessionEndpoints` into a `SessionSaver`, and the start data out of `SessionStartEndpoint`, so both callers share them. No change in behaviour.
- **Watch** (`Features/Watch/`): the token, its login handler, the endpoints and their types, and the mark (`PreSelectRules`, called from the API for real sessions for the first time).
- **Endpoints**: `GET /api/watch/session` (what is up), `POST /api/watch/session` (start or continue), `POST /api/watch/sessions/{id}/progress` (sets done, optional finish time).
- **CSRF guard**: skips the `Origin` check only for endpoints marked as token-only. JSON is still required.
- **Logs**: the user's ID is added to log lines before a token is read, so the watch endpoints add it themselves.
- **Commands**: `watch token <email> [--time-zone]` and `watch revoke <email>`.
- **Contract**: additions only, and the regenerated client. No page changes.
- **Docs**: the spec's scope changes, `Features/Watch/CLAUDE.md`, `api/CLAUDE.md`, `docs/server-setup.md`, and task 115's text in the plan (no Settings card).

## Tests

Each is written first and seen failing. API tests unless named otherwise.

- `WatchTokenTests`: AC-1, 2, 4, and the token after a password change (AC-6).
- `CsrfGuardTests`: AC-3, with and without a token.
- `WatchCommandTests`: AC-5 and AC-21, plus a refused weak token and nothing secret in the output.
- `AccountDeletionTests`: the new table is empty after a deletion (AC-6).
- `WatchStartTests`: AC-7 to 10 and AC-22's marking, with two starts at once.
- `WatchProgressTests`: AC-11 to 18, AC-22's unlogged sets, and AC-23, with an iPad save in between.
- `OpenApiDocumentTests`, `check-openapi.sh`, `check-api-client.sh`: AC-19.
- By hand on production with `curl`: AC-20.

## Order of work

Every step ends with all tests green.

1. Extract `SessionSaver` and the start data; the existing session tests prove nothing changed.
2. Table, migration, token login, CSRF exception and commands.
3. What is up, and start.
4. Sets, the mark, finishing, and the retry when the iPad saves too.
5. Contract, client and docs.
6. All checks on both sides, and the end-to-end tests, as step 1 touches the live session's save.

## Deploy and risks

- The migration only adds a table, so rolling back to the previous version is safe. No new configuration.
- **Biggest risk**: step 1 moves the code that saves every live session. It is its own step, with no other change in it.
- Until you make a token, the watch endpoints answer 401 to everyone.
- No iPad checklist run is needed: the session screen doesn't change.

## Decisions

- 2026-12-29, the owner: `watch token <email>` reads the token, as `garmin connect` reads its key, and never prints it: the server's
  journal keeps a command's output for 14 days. The owner makes it on the Mac with `openssl rand -hex 32`, piped to an
  uncommitted file and to the command over SSH. Only 64 hex characters are accepted, so a weak token can't be stored.
