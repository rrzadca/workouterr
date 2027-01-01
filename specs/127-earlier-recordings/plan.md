---
spec: spec.md
status: approved
---

# Plan: 127. Recordings of earlier activities

## Approach

- **Matching and downloading are separate.** The start (button or command) reads Garmin's list and stores which archive activity is which of Garmin's. The worker's
  rounds, which exist since task 123, then see more activities waiting. So a restart, a deploy or a pause needs no new code: what waits is still worked out from the tables.
- **A match is a row of its own** (`garmin_activity_matches`), not a column on `activities`, for the reason task 123 gave its failures a table: every source shares `activities`, and the lists read it.
- **One service for both starts** (`GarminEarlierRecordings`), called by the endpoint and by the command. The pairing itself is a pure class, tested without a database.
- **The card's state carries the progress**, as a new optional field of `GET /api/garmin/connection`. Rejected: an endpoint of its own for the progress, a second request whose answer could
  disagree with the card's.

## Changes

### Database (migration `AddGarminActivityMatches`, only adds)

- `garmin_activity_matches`: `activity_id` (key, cascades from the activity) and `garmin_activity_id` (`varchar(32)`, as `source_id`). The key allows one match per archive activity. That one of Garmin's goes
  to one archive activity only is kept by the matching, which reads and writes under the user's lock.
- `garmin_connections.earlier_recordings_paused_until`, null for existing rows.

### API: the matching (`Features/Garmin/`)

- `EarlierActivityMatching.Pair` (pure): archive activities and Garmin's (ID, start, elapsed time) → the pairs.
  - It takes every two within 60 seconds (`ActivityWrites.IsSameActivity`), sorts them by the distance of the starts, then of the elapsed times (an unknown one last), then by ID so the
    answer never depends on the order of the input, and keeps each pair whose two sides are both still free.
  - The closest pair always wins, as the spec says, even where another choice would match one activity more. That needs three activities within two minutes.
- `GarminEarlierRecordings.StartAsync(userId, dryRun)`:
  1. Reads the connection: none, needs a key, or paused is an answer at once. Without archive activities it answers zeros and doesn't ask Garmin.
  2. Lists Garmin's activities from the day before the first archive one, with `GarminTokenSource` and the existing `ListActivitiesAsync` (every page). An entry without an ID or a readable start is counted and passed
     over. If *every* entry is like that, the format has changed: it is `UNREADABLE`, not "Garmin has none".
  3. In one transaction under the user's lock (`ActivityWrites.LockAsync`), reads the archive activities, the matches and the stored Garmin activities, pairs what is still free, and adds the rows. Reading after
     the lock is what makes two starts at once safe, also when one is the command's, in another process. Existing matches are never changed.
  4. Answers the counts. `dryRun` stops before the rows are added.
- It holds `GarminSyncGate` while it runs, so the API doesn't list for a sync and for this at once, and a pause that a sync has just met is seen. A sync due then waits a few seconds.
- A refused key and a 429 are stored on the connection by the same code as the downloads' (moved out of `GarminRecordingDownloads` into `GarminConnectionState`). A dry run stores these too: they are about the key,
  not the matches, and the next sync would otherwise run into the same 429.

### API: the downloads (`GarminRecordingDownloads`)

- `FindNextAsync`: first a waiting Garmin activity, as today. Only without one, and when the earlier files aren't paused, the newest waiting activity with a match, asked for by its Garmin ID.
- A 429 on an earlier activity's file also sets `EarlierRecordingsPausedUntil` to 24 hours ahead. `garmin connect` clears it, like `PausedUntil`.
- **Storing checks the match again.** Today `WriteAsync` stores when the activity still exists. An archive activity survives `disconnect --delete-activities`, so a file on its way at that moment would be stored after
  the deletion. For an earlier activity, the match must still be there too.

### API: disconnecting, the command

- `GarminConnectionService.DisconnectAsync` with `deleteActivities` also deletes the recordings, the failures and then the matches of the matched archive activities, in its transaction.
- `garmin earlier-recordings <email> [--dry-run]` in `GarminCommands`. It finds the account as `connect` does (no demo). It prints, on a line each:

  ```
  431 of 1157 activities from the Strava archive are in Garmin.
  0 already have their recording.
  431 wait for it. The API downloads them in the background.
  726 aren't in Garmin.
  ```

  Two more lines only when they aren't 0: files given up, and entries of Garmin's list that couldn't be read. With `--dry-run` the last line is "Nothing was stored."

### API: the contract (through the `api-change` skill)

- `GarminConnectionResponse.earlierRecordings`, optional and nullable: null without archive activities.

  ```json
  { "archiveActivities": 1157, "inGarmin": 431, "stored": 128, "waiting": 300, "givenUp": 3, "pausedUntil": null }
  ```

  `pausedUntil` is null once it has passed. The counts come from two queries: the number of archive activities, and for each match whether it has a recording or was given up. The samples aren't read.
- `POST /api/garmin/earlier-recordings` (`StartGarminEarlierRecordings`): 200 with the whole `GarminStatusResponse`, like "Sync now"; 401; 404 without a connection; 409 `GarminEarlierRecordingsProblem` with its `reason`:
  `KEY_REFUSED`, `PAUSED`, `GARMIN_UNREACHABLE`, `UNREADABLE`. An enum of its own, as the weights' has `NO_WEIGHTS`.
- **`POST /api/garmin/sync` answers the same type**, so it must fill the field too, or the section would vanish after "Sync now". One method builds the answer for all three endpoints.

### Web (`features/settings/`)

- `GarminService`: `startEarlierRecordings()`, `earlierRecordingsFailure()` and `refresh()`. `refresh()` is a request of its own, like `sync()`, and not the resource's `reload()`: a resource whose reload fails loses its value, so
  one lost connection would take the whole card off the page. A failed `refresh()` keeps what is shown, and the next minute tries again. Its answer is dropped when a sync or a start changed the state meanwhile.
- `EarlierRecordingsSection` (`earlier-recordings-section/`), a component of its own as `StravaArchiveSection` is, under the weights. The card renders it only with `earlierRecordings` and a working key.
  - **Something waits**: the bar, the count, Garmin's share, and when it goes on if paused. **Nothing waits**: the button; with matches also the count, Garmin's share and the files given up.
  - "Garmin has none of them" follows a start that found nothing. It isn't stored, so after a reload there is only the button.
  - **Reading again**: an `effect` starts an interval of a minute while something waits and the document is visible, and its clean-up stops it. It depends on a computed boolean, so a new count doesn't restart it. Coming back to the tab reads at
    once, as the count can be hours old.
  - **The bar** is the browser's own `<progress>`, which gives a screen reader its role and value. Its name is the section's heading. It is coloured through Tailwind variants with the tokens (`--surface-*`, `--accent`).
  - After a start that leaves something waiting, the focus moves to the section's heading, as the button it was on is gone.
- Texts under `settings.garmin.earlierRecordings` in `en.json` and `pl.json`, with plural forms.

### End-to-end

- `e2e/garmin-card.spec.ts`, new: an account with an imported archive; `/api/garmin/connection` and the start are answered by the test, as no Garmin is there.

### Docs

- `project-scope.md`: the spec's Scope changes.
- `Features/Garmin/CLAUDE.md` (the matches, the order, the second pause, the check before storing), `features/settings/CLAUDE.md` (the section, why not `reload()`), `api/CLAUDE.md` (the command), `docs/design/README.md` (the bar).
- `docs/server-setup.md`, Garmin: the command, and a query for what still waits. Today's query counts only activities that failed once as waiting.

## Tests

`GarminTestSetup` gains a second instance of the API on the same database and clock. `FakeGarmin` needs nothing new.

| Criterion | Test | Where |
| --------- | ---- | ----- |
| AC-1, AC-4, AC-5 | 60 and 61 seconds; one stored by itself; 101 activities; entries without an ID or a start; only such entries | `GarminEarlierRecordingsTests` (new) |
| AC-2, AC-3 | the closest start; equal starts; an unknown elapsed time; two to one; two to two; the input in another order | `EarlierActivityMatchingTests` (new, no database) |
| AC-6, AC-7, AC-8 | the output's counts; output and logs searched for the ID, name, date, email and key; `--dry-run`, then rounds; run twice, and with an activity added between | `GarminEarlierRecordingsCommandTests` (new) |
| AC-9, AC-10 | each reason: exit code, text, no match; the connection after a 429 and after a refused key | the same |
| AC-11, AC-12, AC-13, AC-14 | the order over two rounds; the second instance; a 429, then 59 minutes, an hour and 24 hours; a 404 and a broken file | `GarminEarlierRecordingsTests` |
| AC-15 | the list, the details and the recording of a matched activity, through the endpoints | the same |
| AC-16 | an import with it renamed, and one without it | the same |
| AC-17 | `disconnect` both ways; `--delete-activities` while its file is being downloaded | `GarminCommandTests`, `GarminEarlierRecordingsTests` |
| AC-18 | the new table's rows | `AccountDeletionTests` |
| AC-19 | the contract's diff | `check-openapi.sh`, `check-api-client.sh` |
| AC-20 | the real key and files | by hand, after the deploy |
| AC-21, AC-22, AC-23 | the answer and the next round; two starts at once; each count, the pause, no archive; the same after "Sync now"; 409 for each reason, 404, 401 | `GarminEndpointTests` |
| AC-24, AC-27 | no section: null, field missing, key refused; a button without a count | `garmin-card.spec.ts`, `earlier-recordings-section.spec.ts` (new) |
| AC-25 | one request a minute; none when hidden, left or done; one at once when visible again; after a failed one the next still comes, and the card stays | `earlier-recordings-section.spec.ts`, fake timers |
| AC-26 | the end, files given up, a pause, each reason, nothing found | the same |
| AC-28 | press, progress, reload; the bar's name and value; English and Polish, both themes; iPad and phone, `hiddenWidth` 0 | `e2e/garmin-card.spec.ts`; its pictures looked at |

The existing test that an archive activity without a match asks for no file stays as it is.

## Order of work

Each step starts with its tests, seen failing, and ends with every check of its side passing.

1. The table, the column and the migration; `AccountDeletionTests`.
2. `EarlierActivityMatching`.
3. `GarminConnectionState` moved out of the downloads, with no new behaviour: the existing tests prove it.
4. `GarminEarlierRecordings` and the command, with `--dry-run`. Nothing downloads yet.
5. The downloads: the order, the 24 hours, the check before storing; `disconnect`.
6. The endpoint and the card's state; the OpenAPI document and the client.
7. The web section and its texts.
8. The end-to-end test and its pictures, the docs, then every check of both sides.

## Deploy and risks

- **Migration**: an empty table and an empty column, so nothing stored is rewritten and the API that still runs during the deploy isn't disturbed.
- **Nothing starts by itself.** After the deploy, in this order:
  1. `garmin earlier-recordings <email> --dry-run` on the server. Far fewer than the expected few hundred means the starts differ between Strava and Garmin: stop there and look, as nothing is stored yet.
  2. The button in Settings.
  3. A day or two later, AC-20's checks.
- **Garmin's limits are unknown.** The list is one request per 100 activities, a handful in a row. A 429 there pauses the syncs for an hour and stores no match.
- **A 429 during the downloads** costs the new activities an hour at most, once a day. If it repeats, there is no gentle
  switch, as the spec leaves a stop button out: `garmin disconnect` stops it, but the syncs too, and connecting again goes on with it.
- **Leaving the page during the start's few seconds** cancels it, and nothing is stored. Afterwards the page can be closed.
- **Old tabs** ignore the new field. **A new page with an older API** has no section (AC-27).
- **Rollback**: the older API ignores the table and the column, keeps showing the recordings already stored, and downloads no more. Its `disconnect --delete-activities` would leave the archive activities' recordings behind.
- The session screen doesn't change, so `/ipad-check` isn't due.

## Decisions

The owner's answer, 2027-01-01:

- **Q1**: the first files come with the worker's next round, within 10 minutes, as the spec says. So the bar can stand at 0 until then. Rejected: making the next sync due at once (recommended), for one extra sync.

## Open questions

None.
