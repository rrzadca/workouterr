---
task: 119
status: done
---

# 119. The watch app's own recordings are never imported

## Why

The watch app saves a strength activity to Garmin Connect for every training (task 116). Workouterr's Garmin sync then imports it,
and the training shows twice: as a session and as an activity. The owner reported it on 2026-12-30. The recording should stay in
Garmin Connect and never be stored in Workouterr.

## Today

- **The watch app** records with the name `Workouterr` and the type strength training (`ActivityRecorder` in
  `watch/source/WatchDevices.mc`). It saves the recording at the finish and each time the app is left, so one training can give
  several.
- **Garmin's sync** runs every 10 minutes. It leaves out a Weight Training activity that overlaps a **finished** session, or starts
  within 60 seconds of its start (`RecordedGymTrainings`, task 101). The Strava archive import has the same rule.
- **Two gaps** follow, as the watch's recordings need a finished session to be recognised:
  - One synced before its session is finished is stored, and shows until the first sync after the finish.
  - One whose session was discarded or deleted is stored, and stays.

### What production says

Checked on 2026-12-30, read-only.

- The sync at 14:30 added three activities and the one at 14:41 removed three. The logs hold counts only, so they don't say
  which activities these were, or why they were removed.
- Two recordings from 2026-12-29, 18 and 10 seconds long, are stored with no session beside them. Both are named exactly
  `Workouterr`, so Garmin keeps the name the watch gives.
- The latest session is from 2026-12-28. The owner deleted the one of 2026-12-30.

## Behaviour

- A strength training named `Workouterr` is never stored, whatever the sessions are: none, in progress, finished, discarded or
  deleted. So it is never in the week, the history or the charts.
- One already stored goes with the next sync, if it is within the sync's 14 days. The two of 2026-12-29 go this way.
- Garmin Connect keeps its copies: Workouterr only reads from it.
- A recording renamed in Garmin Connect is an ordinary strength training: left out only beside a finished session, as today.
- A strength training recorded with Garmin's own app is treated as today.
- The Strava archive import leaves out the same recordings, as both sources share one rule.

## Acceptance criteria

- **AC-1** Given no session, when Garmin has a strength training named `Workouterr`, then a sync doesn't store it. _(API test)_
- **AC-2** Given a session in progress, when Garmin has a strength training named `Workouterr` recorded during it, then a sync
  doesn't store it. _(API test)_
- **AC-3** Given a stored recording named `Workouterr` with no session beside it, when the next sync runs, then it is removed.
  _(API test)_
- **AC-4** Given no session, then a strength training with another name, `workouterr` or `Workouterr 2` included, isn't left
  out; nor is a ride named `Workouterr`. _(unit test of the rule)_
- **AC-5** Given a finished session, when a strength training with another name overlaps it, then it is left out as before.
  _(existing unit and API tests)_
- **AC-6** Given no session, when a Strava archive has a strength training named `Workouterr`, then the import doesn't store it.
  _(API test)_
- **AC-7** After the deploy and one sync, production has no Garmin activity named `Workouterr`. _(manual: a read-only query, as
  only production has the owner's recordings)_
- **AC-8** Given a session on the watch, left and reopened at least once, with a sync before its finish, then the week shows the
  training once at every moment. _(manual: needs the real watch and Garmin's servers)_

## Out of scope

- Deleting recordings from Garmin Connect, or not recording at all: the owner wants them there.
- Joining the several recordings of one training in Garmin Connect.
- Taking the recording's heart rate or calories into the session.
- Garmin's copy in Strava, still deleted by hand (task 116).
- The session shared between the watch and the iPad (task 117).

## Decisions

From the conversation with the owner (2026-12-30):

- The name decides, together with the sport. It works before the finish and after a discard, and needs no change on the watch.
  Rejected: comparing with sessions in progress too, which leaves the recordings of discarded sessions; and waiting for the
  session to finish before importing, which has the same gap.
- The rule is in `RecordedGymTrainings`, so the Strava archive import follows it too. Two different rules caused task 101's bug.

Following from these:

- The name is compared exactly, capitals included. The watch app always writes it the same way, in both languages.
- Accepted: a training whose session is deleted by mistake shows nowhere in Workouterr, though Garmin Connect still has it.
- Accepted: a strength training the owner names `Workouterr` by hand is left out too.
- Accepted: the rule applies to every user's Strava archive, not only the owner's.
- Not checked: whether Strava keeps the name of a recording that Garmin Connect sends it. If it doesn't, today's overlap rule
  still applies there.

## Open questions

None.

## Scope changes

Applied when built, in `project-scope.md`:

- **Garmin → Strength training**: "So is the watch app's own recording (task 116); one synced before its session was finished
  shows until the next sync" becomes "The watch app's own recording, a strength training named `Workouterr`, is always left out,
  with or without a session (task 119). Another one synced before its session was finished shows until the next sync".
- **Strava → Archive import**, own uploads: also left out is the watch app's own recording (task 119; see Garmin).
- **Garmin watch → Recording**: the recording is never imported into Workouterr (task 119).

Also: the feature notes of `Activities` and `Garmin`, and `watch/CLAUDE.md`.

## Plan

A small task: the API only, with no change to the contract, the database or the web app.

**Approach.** `RecordedGymTrainings.Contains` also takes the activity's name, and answers true for a Weight Training activity named
`Workouterr` before it looks at any session. Both writers already call it and already remove a stored activity it leaves out, so
nothing else in them changes.

**Changes**

- `api/src/Workouterr.Api/Features/Activities/RecordedGymTrainings.cs`: the name as a parameter, and a constant for the watch app's
  name with a comment pointing to `WatchDevices.mc`.
- `GarminActivitySync` and `StravaArchiveImporter`: pass the row's name.
- `watch/source/WatchDevices.mc`: a comment only, saying that the API recognises the recording by this name. The app on the watch
  needs no new build.
- The notes and the scope, as above.

**Tests**

| Criterion  | Test                                                                                     |
| ---------- | ---------------------------------------------------------------------------------------- |
| AC-1 to 3  | `GarminActivitySyncTests`, new; AC-3 stores the recording directly, as an older sync did |
| AC-4       | `RecordedGymTrainingsTests`, new                                                         |
| AC-5       | `RecordedGymTrainingsTests` and `GarminActivitySyncTests`, their expectations unchanged  |
| AC-6       | `StravaArchiveImportTests`, new; its CSV helper also takes a name                        |
| AC-7, AC-8 | manual, after the deploy                                                                 |

**Order of work**: 1. the parameter, passed by both writers but not used yet, with every test still green; 2. the new tests, seen
failing; 3. the rule; 4. the scope and the notes; 5. `dotnet build`, `dotnet test` and `dotnet format --verify-no-changes`.

**Deploy and risks**: no migration or configuration. The first sync after the deploy removes the stored recordings, which is the
purpose. Undoing it is a revert, and the next sync then stores those of the last 14 days again. If the name on the watch ever
changes, the API must learn the new one first. The session screen doesn't change, so no `/ipad-check` is due.
