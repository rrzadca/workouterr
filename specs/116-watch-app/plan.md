---
spec: spec.md
status: approved
---

# Plan: 116. Watch app

## Approach

- **One class holds the rules.** `Training` knows the session, the unsent sets, the rest, the 10 seconds and the finish. The
  screens only draw what it says and pass it the buttons. It gets the clock, the storage, the API, the recorder and the
  vibration from outside, so tests give it stand-ins and move the time by hand.
- **Two stored values.** `session` is the API's last answer. `progress` is what the watch adds: unsent sets with their times, the
  rest's end, the finish time. Logging a set writes `progress` once, so the app can be closed at any moment and never hold half of
  a change. A set shows as done if either value says so.
- **One request for everything after the start.** Opening, sending and finishing all use the progress endpoint. With no sets it
  changes nothing and answers with the session as it is now, finished or not, or a 404 if it was discarded.
- **One request at a time**, so answers arrive in order. A successful one removes only the sets it held.
- **One timer**, ticking each second and restarted when a set is logged. It compares the clock with the stored times: rest over,
  10 seconds passed, 30 seconds since the last try.
- Rejected: storing each set under its own key (many writes that can stop halfway), and putting the rules in the screens (they
  can't be tested without pressing buttons).

## Tried first

A throwaway app, built and run on the Mac on 2026-12-29:

- The compiler accepts the project with its strictest type check, and stand-ins work through interfaces.
- Tests run from the command line. The simulator opens a window while they run. (Corrected in the build: Garmin's `monkeydo` exits
  with 1 even when every test passes, so `scripts/test.sh` reads its result line.)
- Weights with two decimals, up to 1000 kg, are written exactly.
- The simulator can start a strength recording.
- 500 sets fit in one stored value; 600 ended the test with an out-of-memory error, which code can't catch. A real training has
  about 30.

Not tried: requests from this app, and anything on the real watch.

## Changes

- **`watch/`**, new and self-contained:
  - `source/`: `Training`, the storage, the API client, the recorder, the texts (values, times, weights), and the screens: start,
    exercise with rest, finish, message, menu.
  - `resources/` (English, icon) and `resources-pol/` (Polish). The decimal mark is a text too, so it follows the language.
  - `test/`: the unit tests and stand-ins, compiled only into the test build.
  - `scripts/test.sh`: builds the tests, starts the simulator, runs them, and closes it if the script started it.
  - `scripts/build.sh simulator|watch`: writes the address and token into an ignored file, then builds.
    - `watch`: production's address and `~/.workouterr-watch-token`; stops with a message naming the file when it is missing.
    - `simulator`: `http://localhost:5080` and a random token of its own, for the local API.
- **Signing key**: `~/.workouterr-watch-key.der`, made once by the owner, outside the repository.
- **Limits**: a session with more than 400 sets isn't opened; the watch says to use the iPad.
- **Finish time**: never before the start. The start has fractions of a second and the watch's clock doesn't, so the start is
  rounded up before comparing.
- **API, database, web, end-to-end tests**: no change.
- **Docs**: the spec's scope changes; `watch/CLAUDE.md`; the root `CLAUDE.md`; the repository layout; `.gitignore`;
  `docs/server-setup.md` section 15 (key, build, copying over USB, what to do after replacing the token).

## Tests

Each unit test is written first and seen failing. They live in `watch/test/`.

| Criterion         | Test                                                                                              | Where              |
| ----------------- | ------------------------------------------------------------------------------------------------- | ------------------ |
| AC-1, AC-2        | Next set, next exercise, passing over one without a target, asking to finish                      | `SetOrderTests`    |
| AC-3              | Each kind of set, whole and fractional weights, both decimal marks                                | `SetTextTests`     |
| AC-4, AC-5        | Rest from its stored end, none after the last set, app reopened during and after a rest           | `RestTests`        |
| AC-7 to 11, AC-21 | Stored before sending, order after failures, a set logged mid-request, reopening, iPad's changes  | `UnsentSetsTests`  |
| AC-12, 13, 15     | One request with sets and finish time, clock behind, finished on the iPad                         | `FinishTests`      |
| AC-14             | 404 drops the session; 401, 409, 500 and no connection keep it                                    | `ErrorTests`       |
| AC-20             | BACK within 10 seconds, after them, and after another set                                         | `UndoTests`        |
| AC-22             | Recording started and saved once, on every way in and out                                         | `RecordingTests`   |
| AC-16, AC-17      | `git status` after both builds; a build without the token's file; the generated file's contents   | By hand, Mac       |
| AC-24             | Every screen in English, Polish and German                                                        | By hand, simulator |
| AC-6, 18, 19, 23  | A whole session on the wrist, noted in the task's review                                          | By hand, epix 2    |

## Order of work

Every step ends with the watch's tests green.

1. Project, scripts, `.gitignore`, and a first screen that asks the API what is up. **The owner copies it to the watch**: this
   proves the key, the token and the copying before anything depends on them.
2. `Training`: order of sets, texts, rest and undo, with the exercise screen.
3. Storage, sending, retries, errors and finishing.
4. Recording. **On the watch again**: going to the watch face mid-session, and sending with the phone locked. These two are the
   least certain, so they are tried before the polish.
5. Polish texts, the unsent mark, and every screen checked in the simulator against the local API.
6. Docs and scope changes, then the owner's whole session.

## Deploy and risks

- **Nothing changes on the server.** Merging still runs the usual deploy, with the same API and web.
- **Before step 1** the owner makes the token and gives it to the server (`docs/server-setup.md`, section 15): the file isn't on
  this Mac yet. The signing key is made then too.
- **Biggest risk**: Garmin Connect may not pass requests on while the phone is locked. No set is lost, but they would arrive only
  once the phone is opened. If so, we decide together whether that is good enough.
- **The recording** may be saved by the watch itself when it closes the app. Then Garmin gets several short activities, as the
  spec already accepts for leaving.
- **A stuck finish** can't block the watch for good: finishing or discarding the session on the iPad clears it.
- **Rolling back** means copying the previous build to the watch. Do it, like any update, with no unsent sets.
- CI doesn't build `watch/`, so a mistake there shows only when the scripts are run.

## Decisions

From the owner's answers (2026-12-29), both as recommended:

- Q1: during a session only the buttons work; touch works just in the menu. The watch treats a tap like START and a swipe right
  like BACK, so a sleeve or a sweaty wrist could log a set. Rejected: touch everywhere, as in most apps.
- Q2: the app asks to finish on a screen of its own: START finishes, BACK takes the last set back, or opens the menu once its 10
  seconds are over. Rejected: Garmin's yes/no dialog after those 10 seconds, as BACK means "no" there and the owner would wait
  for it.

## Open questions

None.
