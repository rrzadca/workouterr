---
spec: spec.md
status: done
---

# Plan: 65. Garmin activities

## Approach

- A new API feature, `Features/Garmin/`, holds the connection, the client and the sync. It writes to the existing
  `activities` table with source `GARMIN`, so the week card and its endpoint need no new code path.
- A sync has two halves. First **fetch** every page from Garmin; then **reconcile** (add, update, remove) in one
  database transaction. A failed page therefore changes nothing, and no transaction is held open during a network call.
- It gets its own worker, like the Strava uploads. The daily `ScheduledJobsWorker` stays for cleanup: its jobs run once
  a day and report deleted rows.
- The 24-hour access token stays in memory only. A restart simply exchanges the key again.
- Rejected: `INSERT … ON CONFLICT` (the change tracker is enough for a few rows), and a job library such as Hangfire
  (one timer doesn't justify it).

## Changes

**Database** (migration `AddGarminConnections`, only adds)

- `garmin_connections`: user ID (key, cascades from the user), encrypted API key, connected at, last synced at, next
  sync at, last sync failed, needs new key.
- `activities` keeps its columns. `sport` holds Garmin's raw key, `time_zone` the offset (`+01:00`).

**API: Garmin**

- `GarminClient` (typed `HttpClient`): exchanges the key and reads the list, 100 per page, oldest first. It reads only
  the fields we store. `Authorization` is redacted from HTTP logs, and no header names the app or you.
- `GarminAccessTokens` (singleton): keeps the token until an hour before it expires. After a 401 on the list, it
  exchanges the key once more.
- `GarminActivitySync`: works out the first date to read, applies the skip rules and reconciles. It only touches Garmin
  activities that started after connecting.
  - It skips a new activity within 60 s of an archive one.
  - It leaves out strength training that overlaps a finished session. If the watch activity arrives before you finish
    the session, the next sync removes it.
- `GarminSyncWorker`: looks for due connections every minute, because the CLI runs in another process and can't wake it.
  The next sync is 10 minutes later, or an hour after a 429.
- One sync runs at a time in the API. Its writes share the archive import's per-user database lock, so the two can't
  store the same ride together. A refusal of an old key can't mark a key you have just replaced.
- `garmin-sport-types.json` (embedded): all 156 types with their parent and our sport type. An unmatched type uses its
  parent's, for example:
  - `mountain_biking`, `enduro_mtb` → `MountainBikeRide`; `indoor_cycling`, `road_biking` → `Ride`
  - `strength_training` → `WeightTraining`; `indoor_cardio`, `mobility` → `Workout`
  - `diving`, `other` and `team_sports` have no match as parents, so an unmatched type there shows a readable name, in
    English in both languages.

**API: contract** (through the `api-change` skill)

- `GET /api/garmin/connection`: `connection` is null, or holds the last sync, whether it failed, and whether a new key
  is needed.
- `POST /api/garmin/sync`: runs a sync and answers the same shape; 404 without a connection.
- `ActivitySource` gains `GARMIN`, which appears in the export.

**API: existing code**

- `StravaArchiveImporter`: leaves out a row within 60 s of a Garmin activity, unless that row is already stored from the
  archive.
- `ListActivities`: turns Garmin's raw key into its readable name.
- CLI: `garmin connect <email>` and `garmin disconnect <email> [--delete-activities]`. The hidden input of `user create`
  moves to a shared helper. No output contains the email or the key.

**Web**

- `GarminService` and `GarminCard`, under the Strava card in Settings: last sync, Sync now, a failed sync, a refused key
  with the command to run. Texts in English and Polish. The card isn't rendered without a connection.

**Docs**

- `project-scope.md` (the spec's Scope changes), the task's Done when, a `CLAUDE.md` for the feature, the Activities and
  Settings notes, the commands, and a Garmin section in `docs/server-setup.md` with the yearly key change.

## Tests

Each is written first and seen failing. API tests use a new `FakeGarmin` with invented activities; your check's output
is not committed.

| Criterion     | Test                                                         | Where                                                                                |
| ------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| AC-1, 2, 15   | connect, refused key, disconnect                             | `GarminCommandTests`                                                                 |
| AC-3 to 9, 11 | stored values, window, pages, removals, duplicates, strength | `GarminActivitySyncTests`                                                            |
| AC-10         | import skips Garmin's copy                                   | `StravaArchiveImportTests`                                                           |
| AC-12, 13, 14 | every 10 minutes, failures, expired token                    | `GarminSyncWorkerTests`, on a fake clock                                             |
| AC-16         | deletion, export                                             | `AccountDeletionTests`, `ExportEndpointTests`                                        |
| AC-17         | endpoints for other users and demos                          | `GarminEndpointTests`                                                                |
| AC-18         | sport mapping                                                | `GarminSportTypesTests`, against the app's sport list and `garmin-activity-types.md` |
| AC-19         | card                                                         | `garmin-card.spec.ts`                                                                |
| AC-20         | contract only grows                                          | `check-openapi.sh`, `check-api-client.sh`                                            |
| AC-21         | real watch and MyWhoosh ride                                 | by hand, after the deploy                                                            |

## Order of work

Every step ends with all checks passing.

1. Send Garmin a made-up key, from the Mac and from the server, to learn how it refuses one and that it answers the
   server's address. This decides which status means "new key needed".
2. Sport mapping and readable names.
3. Table and migration, client, access tokens, `FakeGarmin`.
4. The sync and its rules, then the archive import's rule.
5. The CLI commands.
6. The worker.
7. Endpoints, OpenAPI document, generated client.
8. The Settings card.
9. Docs, then every check of both sides, including `npm run e2e`.

## Deploy and risks

- The migration only adds a table. Nothing calls Garmin until you run `garmin connect` on the server after the deploy.
- **Rollback**: the previous API doesn't know the source `GARMIN`, so its data export would fail. Run
  `garmin disconnect --delete-activities` before going back.
- **Garmin may throttle or block a server's address.** Step 1 shows an outright block early; throttling pauses the sync
  for an hour.
- **An empty answer by mistake** would remove the last 14 days of Garmin activities. The next good sync brings them
  back.
- **MyWhoosh and Strava starts are not compared yet.** If they differ by more than 60 s, a later archive import would
  show such a ride twice; we would then widen the rule.
- The session screen doesn't change, so `/ipad-check` isn't due.
