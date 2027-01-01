---
task: 122
status: approved
---

# 122. Next training's exercises in a dialog

## Why

The start page suggests the next training with its name, description and number of exercises, but not what is in it. The only way to see the
exercises and their targets is to start the session, which saves it at once, and then discard it. The owner asked on 2027-01-01 to see what the
upcoming training holds before starting it.

## Today

- **The card** (`features/home/home.html`): "Next in plan · <plan>", the routine's name, its number of exercises and description, the rotation as
  chips, then "Start session" and "Change plan". Start is off for a routine without exercises.
- **The start page's sections**: the week and "This year" cards are components. The session in progress, the suggestion and the "no plan" hint
  are part of the page's own template.
- **The targets**: `GET /api/sessions/start/{routineId}` answers each entry in order with its exercise's name and metrics, its number of sets and its target.
  It only reads: a session exists from its first save. An entry never done before has no target.
- **Per side**: that answer doesn't say whether an exercise is done one side at a time ("3 × 10/side"). The session screen takes it from the list of
  exercises (`GET /api/exercises`).
- **Starting** (`SessionStarter`): asks for the plan and the targets again, saves the session and opens it. A failure is written under the card. If a session was
  started on another device meanwhile, the card becomes "Session in progress", with a notice. The question "You have a session in progress" can't come up
  from this card, as the page shows the session instead of the suggestion.
- **The details dialog** of task 120 keeps its title and buttons in place while the middle scrolls.

## Behaviour

**Opening**

- The card has a "Details" button between "Start session" and "Change plan" (Q1). It is off when Start is: without exercises, or while a start is on its way.
- It opens a dialog named after the routine, with a spinner until the exercises arrive. Nothing is started or saved.
- The targets are asked for at every opening, so they follow a session edited or deleted since.

**What it shows**

- Under the title: "Next in plan · <plan>", and "Planned weight: 4520 kg" (Q2).
- Every exercise in the routine's order, with its sets and target as the session screen writes them: "3 × 10 @ 40 kg", "3 × 12", "2 × 1:30",
  "3 × 45 s @ 32 kg", with "/side" where it applies. An exercise that is in the routine twice is there twice, each with its own target.
- An exercise never done before: its number of sets and "no target yet" ("3 sets · no target yet").
- The title and the buttons stay in place while the exercises scroll, on an iPad and on a phone. The dialog opens at the top.

**Starting from it**

- "Start session" does what the card's button does (Q4), and the session opens with the targets the dialog showed. The one exception: if a session was
  finished, edited or deleted on another device while the dialog was open, the session follows the newer history.
- If the start fails, the dialog stays and says why, and Start can be tapped again. After closing, the card shows the message, as it does today.
- If a session was started on another device, the dialog closes, and the page shows that session with today's notice.

**Closing**

- Close, Escape and a tap outside close it, and the focus returns to "Details", on Safari too. Closing during a start doesn't stop the start, and the card shows it
  under way.
- The dialog has no address, like task 120's: a reload closes it, and Back leaves the start page and takes the dialog with it.

**When it can't be loaded**: a message with "Try again", which asks only for what failed, and Close. The card's own Start still works.

**The split**: the session in progress and the next training become components. Nothing else on the page looks or works differently.

## Acceptance criteria

**The split**

- **AC-1** Given the two sections are components, then the start page's existing tests pass unchanged. _(existing web unit and end-to-end tests)_

**Opening and reading**

- **AC-2** Given a suggestion, when Details is tapped, then a dialog named after the routine shows a spinner, then the plan's name and the exercises in order with
  their sets and targets, in English and Polish, and no session is saved. _(web unit test)_
- **AC-3** Given an exercise of each kind of metrics, one of them per side, then each target is written as on the session screen. _(web unit test)_
- **AC-4** Given an exercise without a target, then it shows its number of sets, in the language's plural form, and that it has no target yet. _(web unit test)_
- **AC-5** Given weights such as 41.25 kg and 0.1 kg, then the planned weight is the exact Σ sets × weight × reps over the WEIGHT + REPS exercises with a target.
  Given none, or a sum of 0, then the line is left out. _(web unit test, with a unit test of the exact product in the domain library)_
- **AC-6** Given the targets or the exercise list can't be loaded, then the dialog says so without Start, and Try again asks only for what failed. _(web unit test)_
- **AC-7** Given a routine without exercises, or a start on its way, then Details is off. _(web unit test)_
- **AC-8** Given the dialog was closed, when it is opened again, then the targets are asked for again. _(web unit test)_

**Starting**

- **AC-9** Given the dialog, when Start is tapped, then the session is saved for the plan's entry and opened, and no dialog stays over it. _(web unit test)_
- **AC-10** Given the start fails, then the dialog stays with the reason and a second try can succeed. Given an earlier failure of the card's own Start, then
  the dialog opens without that message. _(web unit test)_
- **AC-11** Given a session was started on another device, when Start is tapped in the dialog, then the dialog closes, the page shows that session with the notice, and the
  focus is on "Back to session". _(web unit test)_

**Closing and layout**

- **AC-12** Given the dialog is closed with Close, Escape or a tap outside, then the focus is on Details and the address is still `/`. Given the page is left, then no dialog
  stays. _(web unit test)_
- **AC-13** Given a routine too long for the screen, on an iPad in both orientations and on an upright phone, then the title and the buttons stay on screen while the exercises
  scroll to the last one, and nothing scrolls sideways. _(end-to-end)_
- **AC-14** The dialog's buttons and the card's are 44 px high, in both languages. _(end-to-end, `control-sizes.spec.ts`)_

**Whole flow**

- **AC-15** Given a plan whose next routine has one exercise with history and one without, when the dialog is opened from the start page and the training started from it, then the
  session has the same target for the first and "not set yet" for the second. _(end-to-end)_

## Out of scope

- The same dialog for other routines (the Routines and Plans pages) or for later trainings in the rotation.
- Changing targets, sets or exercises from the dialog.
- Rest times, progression strategies and the exercises' descriptions.
- An estimate of how long the training takes.

## Decisions

From the plan (2027-01-01): a button on the card opens the dialog; it shows each exercise's sets and target; looking saves nothing; the split comes first.

Found while reading the code (2027-01-01), with no real alternative:

- Web only. "Per side" comes from the list of active exercises, which the dialog loads beside the targets; an active routine never holds an archived one.
- The planned weight is added up in the browser. It is a sum of values the API already worked out, not a progression rule, and is counted in whole hundredths like
  every other weight sum. Per-side exercises count once and bodyweight ones only their added weight, as in "Weight lifted".
- The "no plan" hint stays in the page's template: it is neither of the two sections the plan names.

From the owner's answers (2027-01-01), all as recommended:

- Q1: a "Details" button beside Start opens the dialog. Rejected: a tap on the whole card, which nothing shows and which would hold other buttons.
- Q2: each exercise's sets and target, and the planned weight at the top. Rejected: no total.
- Q3: an exercise without a target is left out of the planned weight, and its own row says why. Rejected: no total until every exercise has a target.
- Q4: the dialog has its own Start, the same as the card's. Rejected: only Close.
- Q5: last time's numbers aren't shown, as the session screen has them. Rejected: a line under each target.
- Q6: the session in progress gets no dialog, as "Back to session" shows it all. Rejected: a second dialog.

## Open questions

None.

## Scope changes

To apply to `project-scope.md` when built:

- **Session tracking → the start page**: a new entry after "The start page offers only the session in progress or the plan's suggestion": the suggestion's "Details" button
  opens the next training in a dialog (task 122), with its exercises in order, each with its sets and target or "no target yet", and the planned weight (Σ sets × weight ×
  reps of the exercises with a target, left out without any). Looking saves nothing; the dialog has its own Start, and no address.
- **Training plans**: the suggestion's entry points to it.

## Plan

A small task (web only, no API or schema change), so the plan is here.

**Approach.** The dialog loads its own data, as `EntryDetailsDialog` does, so the page doesn't ask for targets nobody looks at. It starts through the page's own `SessionStarter`,
handed to it by the card, so there is one start at a time and one place that knows its state. The alternative, a dialog that only answers "start" and closes, would
lose the place to show a failure.

**Changes**

- `home/session-in-progress-card/` and `home/next-training-card/` (new): the two sections, moved out of `home.html`. `Home` still works out what they show and provides
  `SessionStarter`, which they inject.
- `home/next-training-dialog/` (new): takes the routine's ID and name, the plan's name and the starter. It loads the start data and the active exercises with `httpResource`. Its frame
  (the host's height, the title with the first focus, the scrolling middle) is task 120's.
- `next-training-card`: opens the dialog, closes it when the card goes (another device's session, or the page left), and gives the focus back to Details. When the card was replaced by
  the session in progress, `Home` moves the focus to that card's button.
- `projects/domain/src/decimals.ts`: `multiplyDecimal` (a decimal with at most 2 places by a whole number), beside `addDecimals`.
- `en.json`, `pl.json`: Details, the dialog's texts and the plural forms of "sets".
- `docs/design/README.md` (the dialog, not in the mockups), `web/CLAUDE.md` (Start page), `project-scope.md`.

**Tests**

| Criterion                   | Where                                                                          |
| --------------------------- | ------------------------------------------------------------------------------ |
| AC-1                        | `home.spec.ts`, `e2e/`: unchanged                                              |
| AC-2 to AC-6                | `next-training-dialog.spec.ts` (new); AC-5's product in `decimals.spec.ts`     |
| AC-7 to AC-12               | `home.spec.ts`: a new group, as they cross the page, the card and the dialog   |
| AC-13, AC-15                | `e2e/next-training.spec.ts` (new)                                              |
| AC-14                       | `e2e/control-sizes.spec.ts`: the dialog joins its list                         |

**Order of work**, each step ending with every test passing:

1. The split alone (AC-1).
2. The exact product, then the dialog with its content and failures (AC-2 to AC-6).
3. The Details button, opening and closing (AC-7, AC-8, AC-12).
4. Starting from the dialog (AC-9 to AC-11).
5. The end-to-end tests (AC-13 to AC-15), then the scope and the notes, then every web check.

**Deploy and risks.** Nothing to migrate or configure. The main risk is the end of a start: the card, and with it the dialog, goes as soon as the new session is known, just before
the page changes. AC-9 and AC-11 check that no dialog or lost focus is left behind. The session screen isn't touched, so no iPad checklist run is due.
