# Live session

Loaded when you work on this folder. The conventions the whole app shares are in `web/CLAUDE.md`.

- Live session (`src/app/features/session/`, its services and helpers in `services/`): `LiveSession` (root service) holds the session in progress as the API
  answers it (`SessionResponse`) plus its routine's start data (previous numbers), shared by the start page (`home`)
  and the session page (`/session`). Every change goes through `change()`, with a pure function from
  `session-changes.ts` (start, change target or set, log, unlog, `toSessionRequest`); it saves the whole session with
  the idempotent PUT once changes stop for `saveDelayMs`, one save at a time (a change made meanwhile is saved next,
  on the version the answer carried), and at once when the page is hidden. The session lives in memory only: `load()`
  asks `GET /api/sessions/in-progress` once per page load, one request shared by every caller (a failure shows the
  page's "Try again" and asks again; an answer that comes after another user logged in is dropped). A failed save sets
  `saveState` to `failed` and `saveError` to the request's error, shown under the page's header with "Try again"
  (`saveNow`); nothing retries by itself, and the next change sends the whole session. A 409 or a 404
  (`isChangedOnAnotherDevice`) loads the session again from the API (`reload`, dropping the change it refused;
  `saveError` is then `reloaded`), and the page goes home when none is left in progress. `finish()` waits for a save on
  its way, sends no other save while its PUT is on its way, and resolves only once that PUT gets through; otherwise it
  rejects with the session still in progress. After a conflict (to the finish or to the save it waited for) it
  rejects with `SessionReloadedError`, which the finish dialog says, so a version changed on another device is never
  finished unseen. Starting a session saves it at once; starting one while another is in progress asks
  (`SessionInProgressDialog`, opened by `SessionStarter`): back to it, or `discard()` it (DELETE on its version, after
  any save on its way; false, deleting nothing, when that save met a conflict) and start. An entry without history starts with no target and empty sets, which can't be logged (`hasValues`)
  until the first set is filled in: while what the exercise started from has no target (`prefill`: the entry's start
  data, or a swap's or an extra's prefill) and no set is logged, the first set is the target's (`targetSetId`), and
  `changeSetOrTarget` makes its change the target's, so every set not logged copies it.
  `MetricSteppers` reuses the routine editor's `Stepper` (empty for no value: − is off, + starts from 0), which steps
  exactly with the domain library's `addDecimals` (weights in whole hundredths).
  `core/utils/format.ts` also has `parseWeight` (at most 2 places) and `formatDaysAgo` (calendar days in the
  session's own time zone).
  The start data comes from `GET /api/sessions/start/{routineId}`, asked for when the session starts and again when
  a session in progress is loaded. The session page loads every exercise (active and archived) with the session.
  Mid-session changes are pure functions in `session-changes.ts` too (add / remove set, skip / restore, swap / undo,
  extra / remove, note, mark), each with a `can…` the card uses to offer it; a skipped exercise is one with no sets.
  `change()` runs `preSelectMarks` (the domain library's `preSelectMark`) on every routine exercise whose mark isn't
  in `chosenMarks`. Swaps and extras start from `GET /api/sessions/prefill/{exerciseId}`, kept in `prefills` (also
  loaded with the session) for their previous numbers; the picker is the routine editor's `ExercisePickerDialog`.
  `FinishSessionDialog` finishes (`finish()`: the same PUT with a finish time, sent at once) and then saves the chosen
  swaps, extras and changed numbers of sets into the routine (`save-to-routine.ts`: `GET` and `PUT` the routine;
  `setChangeOf` compares an exercise with its entry's sets in the start data, and its row starts unticked); it is also the forgotten
  session prompt (`forgottenSince()`, once per page load, on the session page; the start page sends such a session
  there), and the summary (reason `completed`: each exercise's logged sets, "Add exercise" beside "Finish session") the
  page opens after the note and mark that follows the session's last logged set, which starts no rest. `DiscardSessionDialog` asks before discarding. The header shows the elapsed time (`formatClock`); on a phone (the
  `phone:` variant in `styles/global.css`, either way up) only the menu, discard and finish.
  The page shows one exercise's card: the opened one, kept by position (`openedIndex`, since a swap gives the
  exercise a new ID in the same place), set on load to the exercise of the next set and then by the exercise list
  (sidebar rows in landscape, a `rad-form-input-select` in portrait and on a phone held sideways: the `beside:` /
  `stacked:` variants in `styles/global.css`), previous / next (above the card when stacked, under the sidebar's list beside it, with
  "Add exercise"; each button is one `ng-template` shown in both places, the hidden copy `display: none`, so specs see
  both: scope a harness with `ancestor: 'aside'` for the sidebar's; the sidebar is at most as high as the page's box, `100cqh`, and its
  list scrolls itself, by its own `scrollTop`, to an exercise when it is opened), closing the rest's end dialog, closing the note and
  mark dialog and an added extra exercise; logging never moves it. `NoteAndMarkDialog` holds the note and, for a routine entry's exercise, the mark
  (the card has neither): the card asks the page for it after a log that leaves the exercise no set to log, and from
  its "Note and mark" button. Its changes go straight to `LiveSession`, so it only closes (Done, Escape, backdrop),
  and the page then opens the exercise of the next set; with none left after a log, the summary.
  `RestTimer` (root service) keeps the rest as its end time (plus the session it belongs to, also in
  `localStorage['workouterr.restTimer']`, so a reload finds it), never as counted ticks: a 250 ms interval and every
  return to a visible page bring the countdown up to date. Logging a set starts it with the entry's rest time;
  `RestTimerCard` shows it (−15 s / +15 s, skip), `RestEndDialog` opens at zero (the page's effect follows the
  timer's `cueShown`), and `RestSound` beeps (Web
  Audio, unlocked by the logging tap, as Safari requires) when the account's `restTimerSound` is on. `LiveSession`
  drops a rest of another session and keeps the screen on through `ScreenWakeLock` while a session is loaded (asked
  again when the page shows or on the next tap).
