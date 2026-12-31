---
task: 120
status: approved
---

# 120. Session and activity details in a dialog

## Why

A tap on an entry in the start page's week leaves for History (task 68): another page, with a list of over a thousand entries, to read
one card. Getting back resets the week card to the current week. The details open over the start page instead, so the week stays where it
was. Task 121 turns History into weeks without a card beside them, and opens the same dialog.

## Today

- **The week card** (`features/home/week-card/`): every entry is a link to `/history?entry=<id>`, under its day and, on a phone, in the list
  under the week.
- **A session's details** are part of the History page itself (`history.html`, `history.ts`), not a component: the title, date and plan, Edit
  and Delete, then each exercise with its target, logged sets, mark and note. They need the session and both exercise lists (active and
  archived, for metrics and steps).
- **An activity's details** are a component, `ActivityCard`, which loads the activity itself and is read only.
- **Edit and Delete** are dialogs already (`SessionEditorDialog`, `DeleteSessionDialog`). Each closes with what happened (saved, the other
  device's version, deleted), and History updates its list and the plan's rotation from that.
- **The start page after a change**: nothing on it changes sessions today. It hides everything behind a spinner while the active plan loads.
  A reload of the plan after an edit would therefore remove both cards for a moment, and put the year card back on the current year.
- **The dialogs' frame** (radinf-ui) scrolls as a whole, up to the screen's height: in a long one the buttons are at the very end.
- **Back** closes every open dialog at once, without asking about unsaved changes. This is the frame's own behaviour on every page.

## Behaviour

**Opening**

- Tapping an entry in the week, a session or an activity, opens its details in a dialog over the start page. The week stays on the week shown.
- The entries become buttons, as they no longer lead to an address (Q3). They look the same and keep their names for screen readers.
- The dialog opens at once, with a spinner until the details arrive.

**What it shows**

- A session: the routine as the title, its date, time and plan, then what the History card shows: exercises, targets, logged sets, badges, marks and
  notes. Its buttons are Delete, Edit and Close (Q1).
- An activity: its name as the title, then what its History card shows. Its only button is Close: it is read only.
- The title and the buttons stay in place while the middle scrolls, on an iPad and on a phone. The dialog opens at the top.
- Close, Escape and a tap outside close it.

**Editing and deleting**

- Edit opens today's editor over the details, and Delete today's question (Q2). Cancel returns to the details.
- After a save the details show the saved session, with today's "Changes saved" message.
- After a delete both dialogs close, with today's "Session deleted" message.
- When another device changed the session meanwhile, the editor offers what it offers now: save over it, or show the other version, which the
  details then show. Delete shows the other version instead of deleting. When another device deleted it, the details close with today's message.

**The start page after a change**

- The week card, the "This year" card and the plan's suggestion are asked for again, under the dialog.
- Nothing disappears while they load: the week keeps its entries, the year its numbers, and both keep the week and the year shown.
- A session moved to another week leaves the week shown. The details stay open.
- What then fails to load says what it says today: the page's message for the plan, the year card's own message, and a week without the failed
  kind. The change itself is saved, and the dialog isn't affected.

**When the details can't be shown**

- They fail to load: a message with "Try again" in the dialog, which asks only for what failed. No Edit or Delete.
- The entry no longer exists: "This entry is no longer in your history.", with Close only. Once closed, the week is asked for again, so the entry goes
  from it too.

**No address** (Q3)

- The address stays `/` while the dialog is open. A reload closes it and shows the start page on the current week, as on every visit.
- Back leaves the start page, as it does without the dialog, and the dialog closes with it. So does the end of the login.

**Focus** returns to the tapped entry when the dialog closes, on Safari too, which doesn't focus what is tapped. If the entry isn't in the week shown
(deleted or moved), it goes to the week card's title.

**History** keeps its list and its card until task 121 (Q6).

## Acceptance criteria

**Opening and reading**

- **AC-1** Given a week with a session and an activity, then each entry, under its day and in the phone's list, is a button with the
  accessible name its link has today, and nothing in the week leads to History. _(web unit test)_
- **AC-2** Given a session is tapped, then a dialog named after its routine shows a spinner, then the same details as the History card, with Delete, Edit
  and Close. In English and Polish. _(web unit test)_
- **AC-3** Given an activity is tapped, then a dialog named after it shows the same values as its History card, and Close is its only button.
  _(web unit test)_
- **AC-4** Given the session or one of the exercise lists fails, then the dialog says so without Edit or Delete, and Try again asks only for what failed.
  The same for an activity that fails. _(web unit test)_
- **AC-5** Given an entry deleted meanwhile (404), of either kind, then the dialog shows the "no longer" message with Close only, and closing it asks for the
  week again. _(web unit test)_

**Changing a session**

- **AC-6** Given an edit is saved, then the details show the saved values, and the week, the year and the active plan are each asked for once more. Until they
  answer, the week's entries, the year's numbers and the suggestion stay on the page. _(web unit test)_
- **AC-7** Given an earlier week and an earlier year are shown, when an edit is saved, then both are still shown, and those are the ones asked for.
  _(web unit test)_
- **AC-8** Given an edit moves the session to another week, then it leaves the week shown and the details stay open. _(web unit test)_
- **AC-9** Given a delete is confirmed, then both dialogs close, and once the page's requests answer, the entry, its tick and its share of the year are gone and
  the suggestion is the new one. _(web unit test)_
- **AC-10** Given a 409 on saving, then saving over it works, and showing the other version puts it in the details. Given a 409 on deleting, then the details show
  the other version. Given a 404 on saving, then the details close with the message. _(web unit test)_
- **AC-11** Given the week, the year or the plan can't be loaded after a change, then each shows today's failure and the dialog stays. _(web unit test)_

**Closing**

- **AC-12** Given the dialog is open, then Close, Escape and a tap outside each close it, and the address is `/` before, during and after.
  _(web unit test)_
- **AC-13** Given the dialog is open, when the start page is left (Back, or the login ends), then no dialog stays over the next page.
  _(web unit test; Back itself in AC-16)_

**Focus and layout**

- **AC-14** Given the dialog closes, then the focus is on the tapped entry, in the layout on screen; after a delete it is on the week card's title.
  _(web unit test for the title; end-to-end for the entry, as jsdom has no layout)_
- **AC-15** Given a session too long for the screen, on an iPad in both orientations and on an upright phone, then the dialog opens at its top, the title and the
  buttons stay on screen while the exercises scroll to the last one, nothing scrolls sideways, and the buttons are 44 px high. _(end-to-end)_

**Whole flow**

- **AC-16** Given last week shown with a session and an activity, on an iPad and on a phone, then each opens its details and closes with Close, still on last
  week. Then the session is edited: the details show the new value, and after Close the page is still the start page on last week, with the entry following
  the edit. Deleting the session takes it from the week. Back with a dialog
  open leaves the start page and the dialog. _(end-to-end)_
- **AC-17** History's list, card, editing, deleting and address work as before. _(its existing unit and end-to-end tests, unchanged)_

## Out of scope

- History's list and layout: task 121.
- A question before Back throws away an edit in the editor. Back does so on every page with an editor today; it would be one change for all of them.
- The start page opening on the week that was left when returning from another page (it opens on the current one).
- Previous / next between entries inside the dialog, and a link from it to History.
- Opening entries from the "This year" card or from Progress.
- The Strava activity of an edited or deleted session, which stays as it was uploaded.

## Decisions

From the plan: a tap opens a dialog over the start page; it shows what the History cards show; an activity is read only; this task comes before 121.

Found while reading the code (2026-12-31), with no real alternative:

- Web only: every request it needs exists.
- The page must not hide itself while the plan is asked for again after a change, or the year card would lose its year and the focus its entry.
- The title and the buttons stay in place in the details dialog only. The other dialogs keep scrolling as a whole.
- The details need both exercise lists, as in History: without them an exercise's metrics and steps aren't known, so a failed list is a failed load.
- One message for an entry that is gone, of either kind, in the dialog.

From the owner's answers (2026-12-31):

- Q1: Edit and Delete are offered on the start page, so task 121 can use the same dialog. Rejected: read only, with a link to History.
- Q2: the editor and the delete question open over the details, so Cancel returns to them. Rejected: replacing the details.
- Q3: the dialog has no address (not as recommended). A reload closes it, and Back leaves the start page. Rejected: `/?entry=<id>`.
- Q4 and Q5 (telling the kind from the address; the week behind the dialog after a reload) fell away with Q3: the week always knows an entry's kind.
- Q6: History keeps its list and card until task 121; both pages share the details' code. Rejected: the dialog in History already now.

## Open questions

None.

## Scope changes

To apply to `project-scope.md` when built:

- **Session tracking → the week card**: "Tapping an entry, a session or an activity, opens it in History (task 68)" becomes "Tapping an entry, a session or an
  activity, opens its details in a dialog over the start page (task 120; History before that, task 68)", with new entries for:
  - what the dialog shows, Edit and Delete for a session, and the title and buttons that stay while it scrolls;
  - the page following a change without losing the week or the year shown;
  - an entry that is gone says so; the dialog has no address, so a reload closes it.
- **Session tracking → Session history**: the address's "so the week card can open one" goes; `/history?entry=<id>` stays, for a reload.
- **Strava → Activities in the week**: "Tapping one opens its card in the history (task 68)" becomes "Tapping one opens its details, read only, in a dialog (task 120)".

## Plan

A small task (web only, no API or schema change), so the plan is here.

**Approach.** A tap calls `Home`, which opens the dialog with the entry's ID and kind, as every other dialog in the app opens. `Home` owns the
reloads after a change, since the week, the year and the plan are all on its page. The alternative, the week card opening the dialog itself, would make it
reach out to the year card and the plan.

**Changes**

- `history/session-details/` (new): the session's exercises, targets, sets, marks and notes, moved out of `history.html` and `detailView`. It takes the session and
  the exercises, and loads nothing. The History card and the dialog both use it.
- `history/activity-card/`: its values move into `history/activity-details/` in the same way, so the dialog can put the name in its own title.
- `history/session-changes-dialogs.ts` (new): opening the editor and the delete question with their messages, moved out of `History`. It answers `changed` with the
  session, or `deleted`; each page decides what to do with that.
- `history/entry-details-dialog/` (new): takes the entry's ID and kind; loads the session with both exercise lists, or the activity. It tells the page about
  changes through a callback, as `EntriesDialog` does. Its middle scrolls between the title and the footer; the title takes the first focus, so a phone opens it at
  the top.
- `home/home.ts`:
  - opens the dialog when the week card says an entry was tapped, and closes it when the page is destroyed (the frame closes only on Back);
  - when it closes, puts the focus back through the week card;
  - after a change reloads the week, the year and the plan. `loaded` stays true once it has been, as `firstLoadDone` does for the week, except while Try again runs.
- `home/week-card/`: buttons in place of the links, with an output for the tapped entry; `focusEntry(id)`, which picks the visible one of the entry's
  two buttons, else the title. `WeekNavigation` gains `reload()` and keeps its lists while reloading: only a new week empties them.
- `home/year-card/`: `reload()`, which keeps the numbers until the answer. "Try again" and a move show the spinner, as now.
- `en.json`, `pl.json`: Close, and the dialog's loading and failure texts where History's don't fit.
- `docs/design/README.md` (the dialog, not in the mockups), `history/CLAUDE.md`, `web/CLAUDE.md` (Start page), `project-scope.md`.

**Tests**

| Criterion            | Where                                                                                         |
| -------------------- | --------------------------------------------------------------------------------------------- |
| AC-1, AC-6 to AC-9, AC-11 to AC-14 | `home.spec.ts`: a new group with the dialog open |
| AC-2 to AC-5, AC-10  | `entry-details-dialog.spec.ts` (new)                                                          |
| AC-14 to AC-16       | `e2e/week.spec.ts`: task 68's test, rewritten for the dialog; a new one for the long session  |
| AC-15 (44 px)        | `e2e/control-sizes.spec.ts`: the dialog joins its list                                        |
| AC-17                | `history.spec.ts`, `e2e/history.spec.ts`: unchanged                                           |

Task 68's end-to-end test also covers History opened at an entry and scrolled to it. That part stays, reached by address instead of a tap.

**Order of work**, each step ending with every test passing:

1. Move the details and the two dialogs' opening out of `History`; its tests pass unchanged (AC-17).
2. The dialog alone, for both kinds, with its failures (AC-2 to AC-5, AC-10).
3. The start page's reloads that hide nothing (the groundwork for AC-6, AC-7, AC-11).
4. The week's buttons, opening and closing (AC-1, AC-12, AC-13), then changes (AC-6 to AC-9, AC-11) and focus (AC-14).
5. The end-to-end tests (AC-14 to AC-16), then the scope and the notes, then every web check.

**Deploy and risks.** Nothing to migrate or configure, and old tabs keep working: `/history?entry=<id>` stays. The main risk is the start page's
reloads: hiding a card for a moment loses its year or the focus, so AC-6, AC-7 and AC-14 check that nothing goes. The live session screen isn't touched, so no
iPad checklist run is due.
