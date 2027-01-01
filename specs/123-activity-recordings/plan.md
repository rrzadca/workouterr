---
spec: spec.md
status: approved
---

# Plan: 123. Recordings from Garmin

## Approach

- **Four parts, each testable alone**: read the file (`FitRecordingReader`, pure), store the samples (`ActivityRecording`), fetch the
  files (`GarminRecordingDownloads`), and thin them out for the screen (`RecordingPointRules`, pure, in the domain).
- **The downloads follow the sync, in the same worker.** After a good sync, `GarminSyncWorker` runs one round of at most three files. "Sync now"
  calls the sync only, so it never waits; what it stored gets its file in the worker's next round, at most about 10 minutes later. Rejected: a
  worker of its own, which would need its own schedule beside `NextSyncAt`.
- **What is waiting is worked out, not listed**: a Garmin activity without a recording and without a failure on record. So activities stored
  before this task need no backfill. Only a failure gets a row (`garmin_recording_failures`), deleted once a try succeeds. Rejected: columns on
  `activities`, which every source shares and the lists read.
- **Nothing is held open while Garmin answers**: each file is downloaded and read first, then stored in a short transaction under the
  user's lock, which checks that the activity is still there.

### Checked before writing this (2027-01-01)

With throwaway programs outside the repository, made-up files and a throwaway PostgreSQL 18; nothing was asked of Garmin.

- **The SDK writes and reads files on .NET 10**, so the tests can make their own. A day's ride (86,400 samples, 1.8 MB) is read in about 0.2 s, a
  15 MB file in 1.3 s, with no more than about 40 MB held.
- **An absent value isn't null**: the SDK answers the format's marker for "invalid" (heart rate 255, power 65,535, position 2,147,483,647,
  speed 4,294,967). The reader turns each into null, or a pause in the signal would be a heart rate of 255.
- **`speed` also fills `enhanced_speed`**, unless the file has the latter and it is invalid, as in the Zwift ride. So the reader takes
  `enhanced_speed` when valid, else `speed`.
- **A damaged file fails in several ways**: of 20,000 randomly damaged ones, most answer `false`, the others throw one of four exception types, three
  of them not the SDK's own. The reader treats all of them as "can't be read". An empty file answers `true`, with no samples.
- **Arrays with nulls** map to PostgreSQL's own (`smallint[]`) through EF Core. A 3-hour ride takes about 290 KB with every value (random numbers,
  which compress badly, and a cadence twice as wide as the one chosen in Q1): up to about 90 MB a year for 300 such rides, more than the spec's 70 MB, and still little of 20 GB.
- **`HttpClient` logs every address at Information**, and a file's address holds the activity's ID, which AC-18 forbids.

## Changes

### API: reading the file (`Features/Garmin/`)

- Package `Garmin.FIT.Sdk` 21.225.0 (its namespace is `Dynastream.Fit`, whose `DateTime` and `File` clash with .NET's: only this file imports
  it).
- `GarminRecordingFile.Unpack`: the ZIP's `.fit` entry, unpacked into memory. The bytes are counted as they come, as the size a ZIP declares
  can be wrong. Answers the file, no FIT file, or unreadable (broken, or over 20 MB).
- `FitRecordingReader.Read`: the file → the samples and pauses, or unreadable. A sample without a time, or not later than the one
  before, is left out. A heart rate of 0 is null; a position needs both its halves; the
  cadence is its whole turns, without the separate fraction (Q1). A pause runs from a timer stop to the next start; the
  last stop is the end, not a pause.

### API: fetching (`Features/Garmin/`)

- `GarminClient.DownloadFileAsync`: `GET download-service/files/activity/{id}`, at most 5 MB (`LoadIntoBufferAsync` with a limit, so a larger answer is
  never held) and 30 s for the whole answer, body included. The client's own loggers are removed (`RemoveAllLoggers`), so no address is
  logged; the sync and the downloads log their own outcomes.
- `GarminTokenSource`: "the held token; if refused, one new one", moved out of `GarminActivitySync.ListAsync` for both to use.
- `GarminRecordingDownloads.RunAsync(userId)`: one round. Before each file it reads the connection again and stops when it is gone, paused or needs a key.

  | Garmin answers                                   | Then                                                                                     |
  | ------------------------------------------------ | ---------------------------------------------------------------------------------------- |
  | a file with samples                              | stored; its failure row goes                                                             |
  | 404, no FIT file, 5xx, no answer in time         | tried again after 10 minutes, 1 hour, 6 hours and 24 hours, then given up; the round goes on |
  | broken, no samples, or too large                 | given up at once; the round goes on                                                      |
  | 429                                              | `PausedUntil` and `NextSyncAt` an hour ahead, `LastSyncFailed` untouched, no try counted; the round ends |
  | the key refused                                  | `NeedsNewKey`; the round ends                                                            |

- `GarminSyncWorker.RunDueAsync`: after `SyncAsync`, a round, unless that sync failed. A failing round is caught and logged by kind.
- `GarminActivitySync.StoreAsync`: a "Sync now" that is running when a download gets a 429 would clear the pause as it finishes. It now keeps a pause
  that is still ahead.

### API: reading it back (`Features/Activities/`, through the `api-change` skill)

- `GET /api/activities/{id}/recording` (`GetActivityRecording`), one 404 for an unknown activity, another user's, and one without a recording:

  ```json
  { "stretches": [ { "points": [ { "seconds": 0, "latitude": 50.123456, "longitude": 20.123456,
      "heartRate": 140, "power": 201, "cadence": 87.3, "speed": 7.52 } ] } ] }
  ```

  A **stretch** is the time between two pauses, so a gap is in the shape of the answer and can't be missed: a chart breaks its line and a
  map its track there. `seconds` count from the first sample, pauses included. Rejected: a list of pauses beside one list of points, which each
  client would have to combine; one array per value, which is smaller, but unlike every other chart's answer (Caddy compresses it anyway).
- `ActivityDetailsResponse.hasRecording`, optional in the document, from an `EXISTS`, never from the samples.

### Domain (through the `domain-rule` skill)

- `Recordings/RecordingPointRules.Of(samples, pauses, maxPoints)`, with its cases in `contracts/domain-cases/recording-points.json`. The maximum is an
  input (the endpoint passes 1,000), so a case needs only a few samples.
- Up to the maximum, every sample is a point. Above it, each stretch is cut into parts of equal length: the time without pauses, divided by the
  maximum and rounded up to whole seconds. A part's point has its first sample's time, its first position, and the average of each value it
  has. A part without samples has no point. Each stretch can add one point, hence "about" 1,000.
- Rounded in the answer: heart rate and power to whole numbers, cadence to 0.1, speed to 0.01 m/s, positions to 6 decimals (0.1 m).

### Database (migration `AddActivityRecordings`, only adds)

- `activity_recordings`: `activity_id` (key, cascades from the activity), `started_at`, `seconds integer[]`, and one nullable array per value, null as a
  whole when the device never recorded it: `latitudes`, `longitudes` (`integer[]`, the file's own units, exact), `heart_rates`, `powers`,
  `cadences` (`smallint[]`), `speeds` (`integer[]`, mm/s); `pause_starts` and `pause_ends` (`integer[]`).
- `garmin_recording_failures`: `activity_id` (key, cascades), `tries`, `next_try_at` (null: given up).

### Web

- Only the regenerated client (`projects/api-client`). No screen changes, so no end-to-end test does either.

### Docs

- `project-scope.md`: the spec's Scope changes.
- `CLAUDE.md` of `Features/Garmin` (the downloads, the SDK's markers, its licence) and of `Features/Activities` (the recording, the endpoint); the
  domain's list in `api/CLAUDE.md`; `contracts/README.md` (the new cases).
- `docs/server-setup.md`: the API image now has Garmin's SDK too, a second reason for it to stay private.

## Tests

`FitFiles` (new, in the tests) makes FIT files with the SDK and zips them; `FakeGarmin` gains files per activity, scripted statuses, a timeout, and a hook that runs while
a file is being asked for.

| Criterion | Test | Where |
| --------- | ---- | ----- |
| AC-1, AC-2 | every value and its unit; each of the two speed fields; markers, real zeros, a heart rate of 0, half a position; a fraction of the cadence left out | `FitRecordingReaderTests` |
| AC-3, AC-4, AC-5, AC-11 | a new activity; one older than 14 days; the archive's; a renamed one; five waiting: three, newest first, then two | `GarminRecordingDownloadsTests` |
| AC-6, AC-8 | 404 and a ZIP without a FIT file: five tries at their times, a sixth never; a 500 and a timeout, then a success | the same, fake clock |
| AC-7 | a broken ZIP, a broken and a cut-off FIT file, no samples, over 5 MB, over 20 MB unpacked; the next activity still gets its own | the same |
| AC-9 | no request from the worker, "Sync now" or the weights for 59 minutes; the card; no try used; a "Sync now" finishing meanwhile keeps the pause | the same |
| AC-10 | a token refused once; a refused key | the same |
| AC-12 | averages, first position, the maximum | `recording-points.json`; `ActivityRecordingEndpointTests` |
| AC-13 | a pause; 31 seconds apart; no timer events | `recording-points.json`; `FitRecordingReaderTests` |
| AC-14, AC-15 | 404 three ways, 401; `hasRecording` both ways | `ActivityRecordingEndpointTests`, `ActivityEndpointTests` |
| AC-16 | deleted by a sync, by `disconnect`, with the account, and while downloading | `GarminRecordingDownloadsTests`, `GarminCommandTests`, `AccountDeletionTests` |
| AC-17 | the export with a recording stored | `ExportEndpointTests` |
| AC-18 | every log line of a success and of each failure, searched for the ID, file name, position, key and token | `GarminRecordingDownloadsTests` |
| AC-19 | the contract's diff | `check-openapi.sh`, `check-api-client.sh` |
| AC-20 | a real ride; the stored ones; `docker stats` during a round | by hand, after the deploy |

## Order of work

Each step starts with its tests, seen failing, and ends with every API check passing.

1. The package, `FitFiles`, `FitRecordingReader` and `GarminRecordingFile`.
2. `RecordingPointRules`, its cases first.
3. The two tables and the migration; `AccountDeletionTests`.
4. `GarminTokenSource` moved out of the sync, with no new behaviour: the existing Garmin tests prove it.
5. The download in `GarminClient`, without its loggers; `GarminRecordingDownloads`; the worker; the kept pause.
6. The endpoint and `hasRecording`; the OpenAPI document and the client; the web checks.
7. The export and log tests, the docs, then every check of both sides.

## Deploy and risks

- **Migration**: two new, empty tables. Nothing existing is rewritten.
- **First rounds**: the Garmin activities stored since 2026-12-22 come three every 10 minutes. Nothing has to be started by hand.
- **Garmin's limits are unknown.** A 429 also stops the sync for an hour. If the first rounds meet one, lower the number of files per round.
- **Retries are "at least"**: a round comes about every 10 minutes, so a file due seconds after one waits for the next.
- **Memory**: one file at a time, at most 5 MB packed and 20 MB unpacked, plus its samples.
- **Rollback**: the older API ignores both tables, and the database's own cascade still deletes their rows. Nothing to clean up first.
- **Licence**: the SDK's library is only in the API image, which is private; the repository has the package's name and version, not its files.
- The session screen doesn't change, so `/ipad-check` isn't due.

## Decisions

The owner's answer, 2027-01-01:

- **Q1**: the cadence is kept in whole turns (`smallint`); the fraction some FIT files write in a field of its own is left out. So a run's cadence,
  doubled in task 125, can show up to one step per minute too few, and adding the fraction later means downloading the files again. Rejected: both added
  up, as `real` (recommended).

## Open questions

None.
