---
task: 101
status: done
---

# 101. The archive import leaves out a gym training recorded beside a session

## Why

One training should be stored once. When a session is logged in the app and the watch records the same training, Garmin's sync
leaves the recording out, but the Strava archive import can store it. The week, the history, the fitness chart and the "This
year" card then count the training twice. Found while writing the spec of task 99.

## Today

- **Garmin's sync** leaves out a Weight Training activity that overlaps a finished session of the user. An end that touches
  the other's start counts as an overlap. The recording's end is its start plus its elapsed time, or its moving time without
  one, or nothing without both.
- **The archive import** compares only the starts. It leaves out a Weight Training activity that starts at most 60 seconds from
  a finished session's start, and any activity whose ID one of the user's uploads recorded.
- **So** a watch recording started three minutes before the session is left out from Garmin, and then added by the next archive.
- **A left-out activity that is already stored** is removed by the next import, and counted as removed: the import treats it as
  missing from the file.
- **An existing test** (`Import_LeavesOutOwnUploads`) expects a gym training that starts 61 seconds after a session to be stored.
  That is the bug, so this expectation changes.

### What the owner's archive says

Checked on 2026-12-26 in the `activities.csv` of 2026-12-21 (1159 activities).

- 132 Weight Training activities, 19 of them in 2026: 17 watch recordings from January and February, and two without a file, on
  December 15 and 18, which look like the app's own uploads.
- No two gym trainings in the file overlap, so **this archive shows no recording beside an upload**. The problem comes with a
  newer archive, once a session is recorded on the watch too. Sessions that were never uploaded can't be seen in the file.
- Every one of the 132 has an elapsed and a moving time.

## Behaviour

- A gym training in the archive that overlaps a finished session of the user isn't stored, whether it started before, during or
  at the very end of the session.
- One that doesn't overlap a session is stored, as today.
- Only the sport Weight Training is compared. A ride, a walk, or Strava's general "Workout" at the same time as a session is
  stored.
- Only the user's own finished sessions count. A session in progress hides nothing.
- A recording stored by an earlier import goes with the next import of an archive that has it, and counts as removed.
- An import works with the sessions as they are at that moment. A session finished, edited or deleted later changes nothing
  until the next import. If the session is then gone, or no longer overlaps, the recording is added.
- The app's own uploads are left out as before.
- Garmin's sync leaves out the same recordings as today, apart from the rare case in Decisions, Q1.

## Acceptance criteria

The sessions below last from 18:00 to 19:00.

- **AC-1** Given a finished session, when an archive has gym trainings that start before it and end during it, start and end
  during it, start during it and end after it, or start before it and end after it, then none is stored. _(API test)_
- **AC-2** Given a finished session, when a gym training ends exactly at 18:00 or starts exactly at 19:00, then it isn't stored;
  when it ends a second earlier or starts a second later, it is. _(unit test of the rule)_
- **AC-3** Given a gym training without an elapsed time, then its moving time gives its end; without both, it is left out when it
  starts during the session or at most 60 seconds before it, and stored when it starts 61 seconds before. _(unit test of the
  rule)_
- **AC-4** Given a ride, a "Workout" and an activity of an unknown sport during a session, then all are stored. _(API test)_
- **AC-5** Given a session of another user, or one in progress, at the time of a gym training, then the training is stored.
  _(API test)_
- **AC-6** Given a recording stored by an import, when its session is finished afterwards and the same archive is imported again,
  then the recording is removed and counted as removed, and nothing else changes; a third import counts nothing. _(API test)_
- **AC-7** Given a recording left out because of a session, when the session is deleted and the archive is imported again, then
  the recording is added. _(API test)_
- **AC-8** Given an activity whose ID one of the user's uploads recorded, then it is left out whatever its sport and time.
  _(API test, the existing one)_
- **AC-9** Garmin's tests pass unchanged. _(existing API tests)_
- **AC-10** After the deploy and a new import of the owner's archive, no stored Weight Training activity overlaps a finished
  session. _(manual check: a read-only query on the production database, as only it has the owner's sessions; see Decisions, Q3)_

## Out of scope

- Removing stored recordings without an import, for example by a migration or when a session is finished.
- Recordings of any other sport during a session, such as a watch set to "Cardio".
- Showing the user which activities were left out; the section keeps its three counts.
- Taking the recording's heart rate or calories into the session.
- Garmin recordings older than its 14-day window: a session edited later doesn't change them.

## Decisions

Found while reading the code (2026-12-26), with no choice left:

- An activity that only touches a session is left out, as Garmin's sync does today: its rule stays as it is.
- Nothing in the API, the contract, the database or the web app changes, so this is a small task with its plan below.

From the owner's answers (2026-12-26), all as recommended:

- Q1: both sources share one rule: an overlap, or a start within 60 seconds of the session's. Two slightly different rules caused
  this bug. Accepted: Garmin's sync gains the 60 seconds, which changes only a recording without a time, or a very short one, just
  before a session's start. Rejected: the 60 seconds in the import only; no 60 seconds, where an own upload without a time whose
  upload row is gone could come back.
- Q2: a session left open for hours hides a separate gym training done meanwhile, as in Garmin's sync today. Correcting the
  session's finish time and importing again brings the training back. Rejected: counting at most 2 hours of a session, which would
  store a recording started late in a session that really lasted longer.
- Q3: the archive of 2026-12-21, imported again after the deploy, and the query of AC-10 close the task. Accepted: that archive has
  no such recording, so the check proves mainly that nothing else changes; the query is repeated after the next newer archive.
  Rejected: keeping the task open until a new archive arrives.

## Open questions

None.

## Scope changes

Applied when built, in `project-scope.md`:

- **Strava → Archive import**, own uploads: "or a Weight Training activity starting within 60 seconds of one of the user's
  finished sessions" becomes "or a Weight Training activity that overlaps one of the user's finished sessions, or starts within
  60 seconds of its start (an own upload whose row a disconnect deleted, or a watch recording of the same training; task
  101)". Added: the sessions count as they are at the import, and a recording already stored goes with the next one.
- **Garmin → Strength training**: the archive import has the same rule (task 101), so a start within 60 seconds of the
  session's counts too.
- **Start page → "This year" card**: "until the archive import is fixed (task 101)" goes (found at the build).

Also: the feature notes of `Activities` and `Garmin`.

## Plan

**Approach.** The rule moves out of `GarminActivitySync` into a small class of its own without a database, which both writers call.
Each still loads the sessions it needs, because the import needs all of them and the sync only recent ones.

**Changes** (under `api/`)

- `Features/Activities/RecordedGymTrainings.cs` (new): `SessionTimes` (start and finish) and one method that says whether an
  activity (sport type, start, elapsed and moving time) is a recording of one of the sessions. It holds the only
  `"WeightTraining"` constant of the two writers and the 60 seconds.
- `StravaArchiveImporter`: loads each finished session's start and finish, not only the start, and calls the rule. The check of
  the uploads' IDs stays. `OwnUploadWindow` goes, and the class comment is corrected.
- `GarminActivitySync`: `IsGymSession` and its own `SessionTimes` go, and it calls the rule. Its query takes sessions finished up
  to 60 seconds before the earliest activity, so the 60 seconds work at the window's edge too.
- `Activities/CLAUDE.md` and `Garmin/CLAUDE.md`: where the rule is.

**Tests**

| Criterion       | Test                                                                                              |
| --------------- | ------------------------------------------------------------------------------------------------- |
| AC-2, AC-3      | `RecordedGymTrainingsTests` (new, no database)                                                    |
| AC-1, AC-4 to 7 | `StravaArchiveImportTests`, new tests; its CSV helper also takes an elapsed and a moving time       |
| AC-8            | `Import_LeavesOutOwnUploads`: the row 61 seconds after the session's start is now left out        |
| AC-9            | `GarminActivitySyncTests`, unchanged                                                              |
| AC-10           | manual, after the deploy                                                                          |

**Order of work**: 1. the rule with its unit tests, failing first; 2. Garmin's sync on the shared rule, its tests still green;
3. the import's tests, seen failing on stored recordings, then the import on the shared rule; 4. the scope and the notes;
5. `dotnet build`, `dotnet test` and `dotnet format --verify-no-changes`.

**Deploy and risks**: no migration or configuration. Undoing it is a revert, and another import then stores the recordings again.
The next import can remove stored activities, which is the purpose. The risk is a real, separate training that overlaps a session
(Decisions, Q2): it comes back once the session's times are corrected and the archive is imported again. The session screen doesn't change,
so no `/ipad-check` is due.
