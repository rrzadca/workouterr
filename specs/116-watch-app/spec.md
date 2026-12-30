---
task: 116
status: approved
---

# 116. Watch app

## Why

The owner wants to train with only the epix 2 on the wrist: start the upcoming session, mark sets done, see the rest
timer, save the session (2026-12-28; `project-scope.md`, Garmin watch). Task 115 gave the API its watch endpoints. This
task builds the app that uses them.

## Today

- **The API is ready** and doesn't change here: what is up, start, and progress (sets done, optional finish time). Every
  request can be repeated safely.
- **There is no watch code** in the repository. The Connect IQ SDK 9.3.1 and the epix 2 profile are installed on the
  owner's Mac.
- **The token** is made on the Mac into `~/.workouterr-watch-token` (`docs/server-setup.md`, section 15).
- **Duplicates in Workouterr are handled**: a Garmin strength activity that overlaps a finished session is left out of the
  week and the history. One synced before its session was finished shows until the next sync.
- **The connection** goes through Garmin Connect on the iPhone. With Garmin Connect closed there is none (tested
  2026-12-29). Not tested: in the background with the phone locked.

What the platform allows, which shapes the behaviour below:

- The app can record a strength activity with heart rate. Garmin's documentation shows no way for it to write exercises,
  reps and weights as Garmin's own strength sets, and developers on Garmin's forum report the same.
- On the epix 2, going to the watch face from an app that records has closed the app and saved its recording (a Garmin
  forum report from 2022, with no fix stated). The app must survive being closed at any moment.
- The app can store data on the watch, at most 32 KB per value.

## Behaviour

**Opening**

- The app asks the API what is up, and shows the upcoming routine with its number of exercises, the session in progress, or
  "No active plan".
- With a session already stored on the watch, it opens on that session at once, with or without a connection. Unsent sets go
  first; then the session is refreshed from the API.
- Without a connection and without a stored session, it says to open Garmin Connect on the phone, and START tries again.
  Starting a session needs a connection; the rest of the training doesn't.

**Doing a session**

- START starts the upcoming session, or continues the one in progress.
- The screen shows the exercise, the set's number ("2 / 4") and the values it will be logged with ("10 × 40 kg").
- START logs that set. The watch vibrates briefly, and the rest counts down with the next set's name and values on screen.
- At zero the watch vibrates and shows the next set. START during a rest logs the next set at once and starts its rest.
- The session's last set starts no rest.
- UP and DOWN show another exercise, with a rest running too. START then logs that exercise's next set. After an exercise's
  last set the app shows the first exercise, in session order, that still has a set to log.
- An exercise without a target is shown in its turn too, and says "Log on the iPad": START does nothing there, UP and DOWN
  show another exercise, and finishing without it goes through the menu. Once its
  first set is logged on the iPad it has a target, and within 30 seconds the watch can log the others.
- An exercise is skipped by moving on to another. The app comes back to it after the others, and sets never logged are ignored at
  the finish.
- For 10 seconds after a set is logged, BACK takes it back: the set is to be done again and its rest ends. Only the latest
  set can be taken back.
- Otherwise BACK opens a menu: Continue, Finish, Leave.

**Recording**

- While a session is being done, the watch records a Garmin strength activity with heart rate, named after the app. It starts when the
  session is started or continued, also when the app reopens on a stored one.
- It is saved when the owner confirms the finish or leaves, and when the session turns out to be finished or discarded on
  the iPad. It is never paused.
- Leaving and coming back makes two shorter activities in Garmin.

**Sending**

- Every logged set is stored on the watch at once, and sent when it can no longer be taken back: after 10 seconds, or at once when
  another set is logged or the finish is confirmed.
- Sets that couldn't be sent are kept in order and sent together with the next one, and again every 30 seconds while the app
  is open. Nothing is sent while it is closed.
- A small mark shows how many sets haven't been sent.
- The API's answer replaces what the watch shows, so changes made on the iPad appear. Sets still unsent stay marked as done.

**Finishing**

- After the last set, or from the menu at any time, the watch asks whether to finish.
- The finish time is the moment the owner confirms. It is stored on the watch, and goes in one request with every unsent set, so
  the session can't be finished without them.
- Until that request gets through, the app shows "Waiting for the phone". Then it shows "Saved".

**Languages**

- English or Polish, following the watch's language; English for any other. Exercise and routine names stay as written.

**When something is wrong**

- The session was discarded on the iPad: the watch says so and drops it with its unsent sets.
- It was finished on the iPad: unsent sets are still sent, then the watch shows that it is finished.
- The token is refused: the watch says so and keeps the unsent sets.
- Any other error: the sets are kept and sent again later.

## Acceptance criteria

"Watch unit test" is a Connect IQ `(:test)` run in the simulator.

Order of sets:

- **AC-1** Given a session, then the next set is the shown exercise's first set not logged; given its last set logged, then the
  first exercise in session order with a set to log follows, and with none left the app asks to finish. _(watch unit test)_
- **AC-2** Given an exercise without a target, then it is shown in its turn, before the app asks to finish; START does
  nothing there; and once the iPad gave it a target, its other sets can be logged.
  _(watch unit test)_
- **AC-3** Given weight + reps, reps, time, or weight + time, then the set's text shows those values, with whole and fractional
  weights (40 kg, 1.25 kg) written exactly. _(watch unit test)_

Rest timer:

- **AC-4** Given a logged set, then the rest ends its exercise's rest time later, worked out from the stored end time and not from
  counted ticks; given the session's last set, then no rest starts. _(watch unit test)_
- **AC-5** Given the app closed and opened during a rest, then the countdown shows the time really left, or no rest when it is over.
  _(watch unit test)_
- **AC-6** Given the screen dimmed during a rest, then the watch vibrates at zero, within a second of a stopwatch.
  _(manual: the simulator has no real vibration or dimming)_

Unsent sets:

- **AC-7** Given a logged set, then it is in the watch's storage before any request is made. _(watch unit test)_
- **AC-8** Given failed requests, then the unsent sets stay, in the order they were logged and with their own times, and the next
  request holds them all, except a set that can still be taken back. _(watch unit test)_
- **AC-9** Given a set logged while a request is on its way, when that request succeeds, then only the sets it held are
  removed. _(watch unit test)_
- **AC-10** Given the app closed with unsent sets, when it is opened, then they are sent before the app asks what is up.
  _(watch unit test)_
- **AC-11** Given an answer with values changed on the iPad, then the watch shows them, and the sets still unsent stay done.
  _(watch unit test)_

Finishing and errors:

- **AC-12** Given unsent sets and a confirmed finish, then one request holds them all and the finish time; until it succeeds, both
  stay stored and no other session can be started. _(watch unit test)_
- **AC-13** Given a watch clock behind the server's, then the finish time sent is never before the session's start.
  _(watch unit test)_
- **AC-14** Given a 404, then the session and its unsent sets are dropped with a message; given a 401, a 409, a server error or no
  connection, then they are kept. _(watch unit test)_
- **AC-15** Given a session finished on the iPad, then the unsent sets are sent, and the watch shows it as finished.
  _(watch unit test)_

Build and secrets:

- **AC-16** Then the token, the signing key and the built app are ignored by git, and a build without the token's file
  stops with a message naming it. _(manual: `git status` after a build, and a build without the file)_
- **AC-17** Given a build for the simulator, then it holds neither the real token nor production's address. _(manual: inspecting
  the build's generated file)_

Undo, recording and languages:

- **AC-20** Given a set logged less than 10 seconds ago, when BACK is pressed, then it is out of the storage, never sent, to be
  done again, and its rest is over; given 10 seconds passed, or another set logged since, then BACK opens the menu.
  _(watch unit test)_
- **AC-21** Given a set that can still be taken back, then no request holds it until 10 seconds pass, another set is logged, the
  finish is confirmed or the app is opened again. _(watch unit test)_
- **AC-22** Given a session started, continued or reopened, then a recording runs; given a confirmed finish, leaving, or a session
  finished or discarded on the iPad, then it is saved, once. _(watch unit test, with a stand-in for Garmin's recorder)_
- **AC-23** Given a finished session, then Garmin Connect has a strength activity with heart rate, and Workouterr's week shows the
  training once after the next sync. _(manual: needs the real watch and Garmin's servers)_
- **AC-24** Given the watch in Polish, then every text is Polish and a weight has a decimal comma; given English or another
  language, then English. _(manual: the simulator in both languages and a third)_

On the owner's epix 2:

- **AC-18** Given a whole session with the phone out of reach for some of its sets, and the phone locked with Garmin Connect in the
  background for the others, then every set is in the history once. _(manual: needs the real watch and phone)_
- **AC-19** Given the owner going to the watch face in the middle of a session and opening the app again, then it continues at the
  same set. _(manual: the reported behaviour is the real watch's)_

## Out of scope

- Changing reps or weight, notes, marks, adding or swapping exercises, and discarding a session: on the iPad.
- Choosing another routine than the upcoming one.
- +15 s / −15 s on the rest timer. START ends a rest early by logging the next set.
- Exercises, reps and weights inside the Garmin activity.
- Sending sets while the app is closed.
- Removing Garmin's copy of a training from Strava.
- Building or testing `watch/` in CI or `deploy.sh`.
- The Connect IQ store, and other watch models.

## Decisions

From the owner (2026-12-28):

- A set is logged at its target values; missed reps are corrected later on the iPad.
- The app is copied to the watch over USB, with no store listing.

Found while writing, with no choice left:

- **The whole session is stored on the watch**, not only the unsent sets: the app can be closed at any moment, and may be opened
  again without a connection.
- **The rest is stored as its end time**, as in the browser.
- **The token is built into the app.** Whoever can read the app file has the token, so the built file stays out of the
  repository, and a lost watch means revoking the token.
- **The API doesn't change.** Its answers already hold everything the watch shows.
- **It gets its own `plan.md`**, although it touches one side only: it adds a new toolchain and a new folder.

From the owner's answers (2026-12-29), all as recommended:

- Q1: the app always records a strength activity with heart rate. Rejected: no recording, which leaves the training out of Garmin,
  and may let the watch close an idle app. If Garmin Connect is linked to Strava and Workouterr's auto-upload is on, Strava
  shows the training twice: Workouterr's upload stays, as only it has the sets, and Garmin's copy is deleted by hand.
- Q2: a set is held for 10 seconds, and BACK takes it back until then. Rejected: undo while unsent, about a second with a good
  connection; and no undo.
- Q3: an exercise is skipped by moving on to another. Rejected: a "Skip" command, a state only the watch would know; and a fixed
  order.
- Q4: leaving saves the recording, and reopening continues the session. Rejected: sending in the background, a second program to
  write and test.
- Q5: English and Polish, following the watch's language. Rejected: one language, little less work.
- Q6: tested in the simulator and built by hand on the Mac. Rejected: CI, which needs the SDK and a simulator with a display. The
  API's own watch tests catch a change that would break the app.

From the owner's first session on the watch (2026-12-29): the app goes through every exercise of the routine. Replaces
passing over one without a target, which asked to finish with an exercise not done. START doesn't skip it either (2026-12-30): one
press too many after the last set skipped it, and a second one finished the session.

## Open questions

None.

## Scope changes

To `project-scope.md`, when built:

- **Garmin watch**: what the app does (opening, logging, rest, unsent sets, finishing), and the answers above.
- **Session tracking → Rest timer**: the watch has its own, which isn't shared with the iPad.
- **Garmin → Strength training**: the watch app's recording is left out like any other.
- **Non-functional requirements → Online only**: the exception, that the watch keeps unsent sets and sends them later.

And elsewhere: `watch/CLAUDE.md` (conventions and commands), the root `CLAUDE.md` and the repository layout in
`implementation-plan.md` (the new folder), `.gitignore`, and `docs/server-setup.md` (building the app with the token and copying it
to the watch).
