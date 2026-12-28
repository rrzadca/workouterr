---
task: 114
status: approved
---

# 114. Offer every routine change when finishing

## Why

A change made during a session is often one the user wants to keep: a fourth set of bench press, another exercise. The owner asked
(2026-12-28) that finishing a session asks whether such changes go into the routine, and applies them if so.

## Today

- The finish dialog already asks "Save into {routine}?" for each **swapped or extra** exercise with a logged set. Each has a ticked checkbox and
  steppers for sets, rest and ladder. Finishing saves the session, then reads the routine and saves it back with the chosen changes.
- An **added or removed set** is never offered. `project-scope.md` calls it "one-off; the next session uses the routine's set count".
- The session doesn't store how many sets the routine had. The app knows it from the routine's start data, asked for when the session starts and
  again after a page reload.
- The same dialog serves "Finish session", the summary after the last set and the forgotten session, so all three ask.

## Behaviour

- The dialog's "Save into {routine}?" list also has a row for each of the routine's own exercises whose number of sets changed. It has the
  exercise's name, "4 sets instead of 3" and a checkbox, and nothing else to fill in.
- Swapped, extra and changed exercises share the one list, in the session's order.
- Finishing with the box ticked changes that exercise's number of sets in the routine. Its rest, ladder, place, history and progression stay.
- The box starts unticked. Left so, the routine stays as it is.
- The mark for next session doesn't change with the number of sets.
- Nothing changed: no question, as today.

### What counts as a changed number of sets

The exercise needs at least one logged set. With 3 sets in the routine:

| In the session                     | Offered |
| ---------------------------------- | ------- |
| 1 set added, all 4 logged          | 4 sets  |
| 2 sets added, 4 of 5 logged        | 4 sets  |
| 1 set added, 3 of 4 logged         | nothing |
| 1 set removed, both others logged  | 2 sets  |
| 1 set removed, 1 of 2 logged       | 2 sets  |
| nothing added or removed, 2 logged | nothing |
| 1 set removed, none logged         | nothing |
| skipped                            | nothing |

So an added set counts once it is logged, and a set left unlogged never makes the routine shorter. The number offered is at most 20, the
routine's limit (a session allows 30).

## Acceptance criteria

- **AC-1** Given each row of the table, then the app offers what it says. _(web unit test)_
- **AC-2** Given a routine with 20 sets of an exercise and 21 logged, then nothing is offered; given 19 and 21 logged, then 20 is. _(web unit test)_
- **AC-3** Given a swapped or extra exercise, then it is offered as today and never as a changed number of sets. _(web unit test)_
- **AC-4** Given a chosen set change, a swap and an extra, when the routine is saved, then one request holds all three, and the changed entry
  keeps its ID, place, rest and ladder. _(web unit test)_
- **AC-5** Given an entry removed from the routine since the session started, then its set change is left out and the others are saved.
  _(web unit test)_
- **AC-6** Given a changed number of sets, when the dialog opens, then the row says "4 sets instead of 3" and its box isn't ticked.
  _(component test)_
- **AC-7** Given that row left unticked and nothing else chosen, when the session is finished, then no routine request is sent. _(component test)_
- **AC-8** Given that row ticked, when the routine's save fails, then the session stays finished, and "Try again" saves the routine.
  _(component test)_
- **AC-9** Given no change, then the dialog has no "Save into" list. _(component test)_
- **AC-10** Given a routine with 2 sets, when the user adds a third, logs all, ticks the row and finishes, then the routine's next session starts
  with 3 sets. _(end-to-end)_

## Out of scope

- Offering changes to rest time, the ladder, the target or the exercises' order: a session can't change the first two or the order, and the target
  already carries over.
- Changing the routine when a past session is edited in History.
- How swapped and extra exercises are offered.

## Decisions

- 2026-12-28, the owner: after a session with changes to the routine's exercises or sets, the app asks whether to apply them to the routine,
  and applies them on yes.
- 2026-12-28: a routine changed on another device during the session is compared as the app last loaded it. The row names both numbers, so an
  outdated comparison is visible. Storing the starting number would need a schema change for a rare case.

From the owner's answers (2026-12-28), all as recommended:

- Q1: the box for a changed number of sets starts unticked, as extra or dropped sets are often for one day and a shortened routine is easy to
  miss. Accepted: it differs from swapped and extra exercises. Rejected: ticked.
- Q2: an added set counts only once logged, as swapped and extra exercises do. Rejected: the number shown on the card.
- Q3: skipping an exercise never offers to remove it from the routine: a skip is for one day. Rejected: an unticked offer (it would ask after
  each skip, and removing an entry ends its history).
- Q4: the row is yes or no, without a stepper; any other number is set in the routine editor. Rejected: a stepper (a taller dialog).
- Q5: the mark for next session stays as it was pre-selected or picked, against the routine's number of sets during the session. Accepted: after
  saving 2 sets instead of 3, both done as planned, the next target stays the same unless the user picks increase. Rejected: working it out
  again (the mark would change after the user saw it).

## Open questions

None.

## Scope changes

To apply to `project-scope.md` when built, all in Session tracking:

- **Mid-session changes → Add or remove a set**: "one-off; the next session uses the routine's set count" gains "unless the user saves the change into
  the routine when finishing".
- **When finishing the session**: the offer covers a changed number of sets too, with the rules above.
- **Summary**: "the same offer to save swapped and extra exercises into the routine" becomes the same offer to save changes into the routine.

## Plan

Web only: the API's `PUT /api/routines/{id}` already takes entries with their IDs, which is what keeps an entry's history.

### Changes

- **`session/services/save-to-routine.ts`**: a pure function gives the set changes to offer, from the session's exercises and the start data by
  entry ID. `routineWithSaved` also takes the chosen set changes and replaces only `sets` on the matching entries.
- **`session/finish-session-dialog/`**: rows become two kinds, an exercise to save (as today) and a set change (checkbox only), in the session's
  order. The save runs when either kind is chosen.
- **`public/i18n/en.json`, `pl.json`**: `session.finish.setsInsteadOf` with its plural forms, picked by `pluralKey`.
- **Comments and notes**: `addSet`'s comment ("for today only"), `session/CLAUDE.md`.
- **`project-scope.md`**: the scope changes above.

### Tests

| Criterion    | Where                                                         |
| ------------ | ------------------------------------------------------------- |
| AC-1 to AC-5 | `session/services/save-to-routine.spec.ts`                    |
| AC-6 to AC-9 | `session/finish-session-dialog/finish-session-dialog.spec.ts` |
| AC-10        | `web/e2e/live-session.spec.ts`                                |

### Order of work

1. The set changes to offer (AC-1 to AC-3), then saving them (AC-4, AC-5), tests first.
2. The dialog's rows and texts (AC-6 to AC-9), tests first.
3. The end-to-end test (AC-10), then the notes and the scope.
4. `npm run lint`, `npm run build`, `npm test -- --watch=false`, `npm run e2e`.

### Deploy and risks

No migration, configuration or contract change. An open tab on the old build keeps working without the new question. The session screen changes, so
`/ipad-check` is due after the deploy.
