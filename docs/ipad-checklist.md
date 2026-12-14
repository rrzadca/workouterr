# iPad checklist

The things only a real iPad can show: Safari's own handling of the screen, sound, timers and the keyboard, which the
Playwright tests on WebKit don't reproduce. Run it on the iPad against production after a deploy that touches the
session screen or the offline code. Note the result of each run under its item and turn any failure into a plan task.

Before you start: the iPad is not in silent mode, the volume is up, and a routine is ready to start.

## 1. The screen stays awake

- **Check:** start a session, log a set, then leave the iPad untouched for longer than its Auto-Lock time
  (Settings → Display & Brightness → Auto-Lock).
- **Expected:** the screen stays on for as long as the session is open, and the toolbar shows the eye badge
  (on wider screens). Once the session is finished or discarded, the iPad locks as usual again.

## 2. A sound at the end of the rest

- **Check:** log a set so the rest timer starts, keep the app open and wait for the rest to end.
- **Expected:** two short beeps and the rest-end cue on screen. In silent mode the beeps are muted; that is Safari's
  behaviour, not a bug.

## 3. The timer is right after locking

- **Check:** log a set, lock the iPad with the side button for about a minute, then unlock it.
- **Expected:** the rest timer and the elapsed time show the real time that passed, not the moment the iPad was
  locked. A rest that ended while locked shows the cue on return (it may stay silent).

## 4. Airplane mode mid-session and sync

Applies from task 46 (offline data) on; until then the app shows the "can't reach the server" page offline.

- **Check:** start a session, turn on airplane mode, log the remaining sets and finish, then turn airplane mode off.
- **Expected:** logging works offline, the offline indicator shows, and once back online the session syncs and
  appears in the history with every set.

## 5. Touch targets

- **Check:** log a whole exercise one-handed, between sets, in both orientations: steppers, the log button, previous
  / next, the exercise list, the note and mark dialog.
- **Expected:** every tap hits what you meant the first time; nothing needs zooming or a second try.

## 6. Decimal comma

- **Check:** with the app in Polish, type a weight with a comma (`22,5`) in a set and in the exercise editor's weight
  step.
- **Expected:** the decimal keyboard opens, the comma is accepted and the value is saved exactly as `22.5`.

## Runs

| Date | Version | 1 Awake | 2 Sound | 3 Timer | 4 Offline | 5 Touch | 6 Comma | Notes |
|------|---------|---------|---------|---------|-----------|---------|---------|-------|
| 2026-12-14 | `07d0511` | Pass | Pass | Pass | n/a (task 46) | Pass | Pass | First gym session; mostly landscape |
