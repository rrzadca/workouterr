---
task: 123
status: approved
---

# 123. Recordings from Garmin

## Why

An activity's details show only totals. The owner wants its track on a map and charts of its heart rate, power, cadence and speed (the
plan, Activity recordings, 2027-01-01). Tasks 124–126 draw them; this one brings the data: what the device recorded, moment by moment.

## Today

- **The sync** (`GarminActivitySync`) reads Garmin's activity list every 10 minutes, and on "Sync now", over the last 14 days. It stores
  totals only. Positions, power and cadence are "never stored" (`project-scope.md`, Garmin).
- **When Garmin fails**: a failed sync changes nothing; a 429 pauses every request for an hour; a refused key stops them until it is
  replaced. All of that is one row per user, `garmin_connections`.
- **Reads**: `GET /api/activities` (lists) and `GET /api/activities/{id}` (the details dialog). Neither knows of a recording.
- **Deletion**: an activity goes when it is deleted in Garmin Connect (inside the 14 days), found to be a gym session, or with
  `garmin disconnect --delete-activities` or the account.
- **Export**: a ZIP with `workouterr-export.json` and `sets.csv`. The whole account is loaded into memory, then streamed.
- **Server**: 1 GB of memory, 20 GB of disk. The repository is public; the container images are private.
- **Stored Garmin activities** are few: only those since the account was connected (2026-12-22 at the earliest).

### What Garmin gives

From Garmin's official Python client (the plan, 2027-01-01): `GET /download-service/files/activity/{id}` answers the original file in a
ZIP; a device's recording is a FIT file.

Checked with the owner's key on 2027-01-01, by read-only scripts that printed types, sizes and counts only.

|                       | Gravel ride (Edge 540)  | Hike (Epix 2)         | Zwift ride     | MyWhoosh ride  |
| --------------------- | ----------------------- | --------------------- | -------------- | -------------- |
| Elapsed               | 2 h 5 min               | 5 h 36 min            | 18 min         | 59 min         |
| ZIP / unpacked        | 256 KB / 480 KB         | 196 KB / 449 KB       | 24 KB / 120 KB | 49 KB / 90 KB  |
| Samples               | 7,226                   | 3,664                 | 1,072          | 3,570          |
| Seconds between two   | 1                       | 1 to 31, irregular    | 1              | 1              |
| Timer events          | start and stop          | start and stop        | start and stop | none at all    |
| Pauses                | 4, of 42 to 83 s        | none                  | none           | none           |
| Position              | yes                     | yes                   | yes            | yes            |
| Heart rate, cadence   | yes                     | yes                   | yes            | yes            |
| Power                 | yes (4 samples lack it) | no                    | yes            | yes            |
| Speed                 | `enhanced_speed` only   | `enhanced_speed` only | `speed` only   | `speed` only   |

- Each ZIP holds one FIT file. No answer had a header about limits.
- **The watch doesn't record every second**: up to 31 s pass between two samples while it runs. A long silence is therefore no sign of a pause; the
  file's timer events (start, stop) are. MyWhoosh writes none, so a file without them has no pauses.
- MyWhoosh's heart rate is 0 in one sample: a lost signal written as a number, not a heart rate.
- A value can be listed in every sample and be invalid in each (Zwift's `enhanced_speed`): what counts is a valid value, not that the field is there.
- The past year has 183 activities, and none typed in by hand, so what Garmin answers for one is unknown. Strength training (18) has a file too, presumably
  without positions.

## Behaviour

- **New activities**: once the sync has stored a Garmin activity, the API downloads its original file in the background and keeps its
  samples. "Sync now" doesn't wait for it.
- **Activities stored before** this task get their recording the same way, newest first. Activities from the Strava archive don't (task
  127).
- **Once**: an activity that has its recording is never downloaded again, even when it is renamed or corrected in Garmin Connect.
- **A sample** holds its time and, where the device recorded them, the position, heart rate, power, cadence and speed. A missing or
  invalid value is absent, never 0; a real 0 (coasting) stays 0, but a heart rate of 0 is a missing one. Cadence is kept in whole turns, as the file writes it (one leg on foot: task 125); a
  separate fraction is left out (the plan, Q1).
- **Pauses**: the times the timer stood still are kept with the samples, as the device wrote them.
- **Everything else in the file** is read past and never stored.
- **Nothing in the sync depends on it**: a download that fails, or a file that can't be read, never fails the sync, changes an activity,
  or stops the other downloads.
- **Trying again**: a failure that may pass is tried again, less and less often: five tries over about 31 hours,
  then given up. A file that can't be read is not asked for again.
- **Throttled** (429) during a download: Garmin is left alone for an hour, as for a sync, and that activity hasn't used up a try. The
  Settings card doesn't call it a failed sync, as the sync succeeded.
- **A refused key** during a download stops everything until it is replaced, as today.
- **Reading**: `GET /api/activities/{id}/recording` answers the recording, thinned out for the screen: at most about 1,000
  points, averaged, with pauses as gaps. The details say whether there is one (`hasRecording`).
- **Deletion**: a recording goes with its activity and its account.
- **The export** doesn't change: it has the activities, without their recordings.
- **Logs** carry the user's ID, counts, statuses and kinds of failure: never a position, a value, a file name or the activity's ID.
- **On screen** nothing changes.

## Acceptance criteria

API tests run against `FakeGarmin`. Sample files are made up: no file or position of the owner enters the repository, which is public.

- **AC-1** Given a FIT file with every value, when it is read, then each sample has its time, position, heart rate, power, cadence and
  speed in the right units; the speed is read from either of the format's two speed fields. _(unit test)_
- **AC-2** Given missing and invalid values, then those are absent and the sample's others stay; given a 0 for power, cadence or speed, then it is 0; given a heart rate of 0, then it is absent.
  _(unit test)_
- **AC-3** Given a new activity, when the sync and the downloads have run, then its recording is stored. _(API test)_
- **AC-4** Given a Garmin activity stored before this task, then it gets its recording, also when it is older than the sync's 14 days; one
  from the Strava archive is never asked for. _(API test)_
- **AC-5** Given an activity with its recording, when it is renamed in Garmin and synced, then the name changes and no file is asked for.
  _(API test)_
- **AC-6** Given no file (404), or a ZIP without a FIT file, then the activity stays without a recording, the sync counts as good, and the
  file is asked for five times (at once, then after 10 minutes, 1 hour, 6 hours and 24 hours more) and never again. _(API test, fake clock)_
- **AC-7** Given a broken ZIP, a broken FIT file, one without samples, or one over the size limit (5 MB packed, 20 MB unpacked), then it isn't asked
  for again and the next activity still gets its recording. _(API test)_
- **AC-8** Given a 500 or a timeout, then it is tried again later and succeeds. _(API test, fake clock)_
- **AC-9** Given a 429, then Garmin gets no request of any kind for an hour, the card doesn't show a failed sync, and the download goes on
  afterwards. _(API test, fake clock)_
- **AC-10** Given a token refused during a download, then the key is exchanged once and the download goes on; given a refused key, then the
  connection needs a new one and nothing more is asked. _(API test)_
- **AC-11** Given more than three activities waiting, then a round (every 10 minutes) asks for three, newest first, one at a time.
  _(API test)_
- **AC-12** Given a long recording, then the endpoint answers at most about 1,000 points, each the average of the values in its part of
  the time and the part's first position as recorded; given 1,000 samples or fewer, every sample. _(unit test, API test)_
- **AC-13** Given a pause (the timer stopped), then the answer has a gap there, and no average reaches across it; given samples 31 seconds
  apart while the timer runs, then there is no gap; given a file without timer events, then it is read and has no gaps. _(unit test)_
- **AC-14** Given another user's activity, an unknown one, or one without a recording, then the endpoint answers 404; without a login,
  401. _(API test)_
- **AC-15** Given activities with and without a recording, then the details say which. _(API test)_
- **AC-16** Given a recording, when its activity is deleted (by a sync, by `disconnect --delete-activities`, with the account), then it is
  gone. An activity deleted while its file is downloading stores nothing. _(API test)_
- **AC-17** Given an activity with a recording, then the export holds the activity as before and nothing of the recording. _(API test)_
- **AC-18** Given a download that succeeds and ones that fail, then the logs hold no position, value, file name, activity ID, key or token.
  _(API test)_
- **AC-19** The OpenAPI document and the generated client only gain things. _(contract checks)_
- **AC-20** In production, a new ride has its recording after a sync, the activities stored before have theirs, and the API's memory stays
  within what the server has. _(manual: needs the real key and devices)_

## Out of scope

- Anything on screen: tasks 124 (heart rate), 125 (power, cadence, speed) and 126 (map).
- Recordings of the archive's activities (task 127).
- Altitude, temperature, laps, and the watch's own analysis. Altitude would allow an elevation profile, which no task asks for. Adding one
  later means downloading the files again.
- Example recordings in the demo account: a demo's activities have none.
- Recordings in the data export (Q5).
- Files other than FIT (GPX, TCX), which Garmin may give for an activity uploaded by hand: treated as no FIT file.

## Decisions

From the plan (2027-01-01): the samples come from Garmin's original file, not from Strava, whose API policy forbids storing its data; each
file is downloaded once; the values are time, position, heart rate, power, cadence and speed; nothing shows yet.

The owner's answers, 2027-01-01:

- **Q2**: the samples are in a table of their own, one row per activity with an array per value: one read gets a recording, the lists never
  touch it, and PostgreSQL compresses large arrays by itself. At about 22 bytes a sample, 300 3-hour rides a year are at most 70 MB. Rejected: a
  row per sample (10,800 rows for one ride); a compressed blob (unreadable in SQL).
- **Q3**: the original file isn't kept: it holds more than the app uses. A value added later means downloading again. Rejected: keeping it.
- **Q4**: the endpoint answers at most about 1,000 points, averaged; a short sprint in a long ride looks lower than it was. Every sample stays
  stored, so the number can change without downloading anything. Rejected: every sample (several hundred KB for a chart 700 pixels wide).
- **From the check**: a pause is where the timer stopped, never a long silence, as the watch leaves up to 31 s between samples. The limits are
  5 MB packed and 20 MB unpacked: 20 and 40 times the largest file seen, and far more than a day's ride needs, yet small enough for the
  server's memory one at a time. 1,000 points fit: the gravel ride gets one about every 7 seconds, the hike one every 20.
- **Virtual rides** show no map (the owner, 2027-01-01): task 126 applies it. Their positions are stored like any other's here, so this task has
  no rule of its own for them.
- **Q5**: the recordings are **not** in the export, so "export all data" gets a named exception. The originals can be downloaded from Garmin
  Connect. The export's description and the privacy policy say the ZIP holds "everything"; both texts stay, as only the owner's account
  can have recordings. Rejected: a file each in the ZIP (recommended); inside `workouterr-export.json`.
- **Q6**: the details get an optional `hasRecording`, and the endpoint answers 404 without a recording. Rejected: only the 404.
- **Q7**: five tries over about 31 hours for what may pass (no answer, a 5xx, no file yet); a file that can't be read or is too large is given up at
  once. Rejected: every 10 minutes for 14 days; one try.
- **Q8**: three files every 10 minutes, after the sync, one at a time. Rejected: all at once (a 429 also stops the sync for an hour).
- **Q9**: Garmin's SDK (`Garmin.FIT.Sdk`, 21.225.0 when read) reads the files. The owner accepted its licence (last updated 2022-10-12) on
  2027-01-01. It knows every value, unit and variant of the format, and can write the made-up files for the tests. What the licence asks of
  the project: the library isn't passed on to third parties, so the container images, which hold it, stay private (2c); none of its source
  or documentation goes into the public repository (4); using it after an update accepts that version's terms (10, 11g); and either side can
  end it with 30 days' notice, after which the library must go (9). Rejected: a reader of our own (some 200 lines, its mistakes ours to find).
- **Q10**: the privacy policy doesn't change: only the owner's own account can be connected (2026-12-22, task 65). Rejected: a new version, which
  would ask every user for consent again.

## Open questions

None.

## Scope changes

- **Garmin → Kept per activity**: "Descriptions, places, power and the rest are never stored" becomes "Descriptions, place names and the rest are never
  stored".
- **Garmin**, a new point "Recording": the original file downloaded once, what is kept, the file not kept, the tries, a few files per round, a
  failure never failing the sync, the thinned-out answer, and going with the activity.
- **Garmin → Sync**: a throttled download pauses the syncs too.
- **Accounts → Export**: the recordings of Garmin activities are left out, as the originals are in Garmin Connect.
- **Tech stack and hosting**: Garmin's FIT SDK reads the recordings; its licence was accepted on 2027-01-01, and because of it the container
  images stay private.
- **Non-functional requirements → Privacy**: recordings hold positions; they are only the owner's, and never in the logs.
