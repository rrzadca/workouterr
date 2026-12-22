---
task: 68
status: approved
---

# 68. Open an entry from the week card

## Why

The start page's week says what was done, in a name and one number (task 67); the History page has the rest (task 66).
Getting from one to the other means opening History and finding the same entry again in a list of over a thousand. This
task makes the entry itself the way there (decided 2026-12-22, task 66's Q7).

## Today

- **The week's entries** are plain text with an icon: under the day on an iPad, in a list under the week on a phone.
  Nothing happens on a tap.
- **History** (`/history`) loads every session and activity, and opens on the latest. Which entry is picked is kept
  only in the page: the address never changes, a reload goes back to the latest, and nothing outside the page can say
  which entry to open.
- **The list** scrolls on its own beside the card, and always starts at the top.
- **An entry that is gone**: an activity removed while the page is open says so in its card. An ID that isn't in the
  list falls back to the latest entry, silently.
- **On an upright phone** History keeps the iPad's two columns. The list takes 240 px, which on a 375 px screen leaves
  the card about 70 px: too narrow to read. Task 66 left this as it was.
- **IDs**: sessions and activities both have UUIDs, so one never matches the other's. An activity keeps its ID through a
  second import or a sync.

## Behaviour

- Every entry in the week is a link to History, the whole of it (icon, name and duration or distance), at least 44 px
  tall: under the day and in the phone's list, for sessions and activities alike.
- Tapping one opens History with that entry picked: its card is shown, its row is marked, and the list is scrolled so
  that the row is in view.
- The filter is on All, as on every visit, so an entry of either kind is listed.
- Back returns to the start page, on the current week, as every visit to it does.
- The address names the entry. Picking another in History changes it, and so does deleting the shown session, without
  adding a step to Back. A reload shows the same entry.
- Opened from the sidebar, with no entry named, History shows the latest, as today.
- If the entry no longer exists (deleted, or removed by an import or a sync), a message stands where the card would
  be: "This entry is no longer in your history." The list is there from the top with nothing marked, to pick from. An
  address with another user's ID, or with something that isn't an ID, does the same.
- If the sessions or the activities fail to load and the entry isn't among what did load, the page can't know whether
  it exists. It shows the latest of what loaded, with the notice it has today, and Try again then shows the entry
  asked for, unless another was picked meanwhile.
- On an upright phone the list stands above the card, each as wide as the screen and scrolling on its own.

## Acceptance criteria

**The week card**

- **AC-1** Given a week with a session and an activity, then each entry is one link to History naming that entry, under
  the day and in the phone's list; its accessible name has the icon's name, the title and the detail. _(web unit test)_

**History**

- **AC-2** Given an address naming a session that isn't the latest, when the page opens, then its card is shown, its row
  is the one marked, and the list is scrolled to it. _(web unit test; the scrolling itself in AC-9)_
- **AC-3** The same for an activity. _(web unit test)_
- **AC-4** Given an address without an entry, then the page opens on the latest one and the list isn't scrolled. _(web
  unit test, the existing ones unchanged)_
- **AC-5** Given an address naming an entry that isn't in the history, then the message is shown in the card's place, no
  row is marked and no details are asked for; when a row is picked, its card replaces the message. In English and
  Polish. With nothing in the history at all, the page shows its empty message. _(web unit test)_
- **AC-6** Given the entry's kind failed to load, then the latest of the other kind is shown with the notice and no "no
  longer" message; after a Try again that works, the entry asked for is shown, or the one picked meanwhile. _(web unit
  test)_
- **AC-7** Given an entry is picked, or the shown session deleted, then the address names the entry now shown, in place
  of the one before (no new step in the browser's history). _(web unit test)_
- **AC-8** Picking a row in the list doesn't scroll the list. _(web unit test)_

**Whole flow**

- **AC-9** On an iPad-sized and on a phone-sized viewport, given a past week with a session and an imported activity, and
  enough later entries that neither row is in view when the list is at its top, when each is tapped, then History shows
  its details, readable in full width, with its row in view; Back returns to the start page, and a reload in History
  keeps the entry. _(end-to-end, both iPad projects, resized to a phone)_
- **AC-10** Lint, build, unit tests and end-to-end tests pass. _(the checks)_

## Out of scope

- The start page opening on the week that was left: the scope says it always opens on the current week, so Back from an
  entry three weeks ago returns to this week. If that annoys in use, it is a task of its own.
- Keeping History's filter in the address: it opens on All every time (task 66).
- Tapping a day or its tick.
- Going on to the entry after logging in: a logged-out visitor lands on the start page, as with every address today.
- Links to entries from Progress or the session summary; the address makes them possible later.

## Decisions

- 2026-12-22 (the plan, task 66's Q7): sessions and activities behave the same, under the day and in the phone's list.
- 2026-12-22: web only. History already loads every entry, so the API needs nothing new.
- 2026-12-22: an entry is a real link, not a button: it goes to an address, so a screen reader says so and a long press
  can open it in a new tab.
- 2026-12-22, Q1: the address names the entry as `/history?entry=<id>`. An entry is a choice within one page, and its ID
  is unique across both kinds. Rejected: `/history/<id>` and a path per kind, which need more routes for the same page.
- 2026-12-22, Q2: the address follows what is picked or deleted in History, replaced rather than added, so a reload keeps
  the place and Back still leaves in one step. Rejected: an address that only opens (a reload jumps back to the first
  entry, or to one just deleted); one removed once read (a reload loses the entry).
- 2026-12-22, Q3: an entry that no longer exists shows a message in the card's place, with nothing marked. Rejected: the
  latest entry, with a notice or silently, as it is not the one asked for.
- 2026-12-22, Q4: on an upright phone the list stands above the card, at most about 40% of the height, both full width,
  on every visit to History. This changes what task 66 left alone. Rejected: one at a time with a back button (a new way
  of moving through the page); leaving it (the card is too narrow to read).
- 2026-12-22, Q5: an entry has no permanent sign that it can be tapped, only the list rows' hover background and focus
  ring. Rejected: a chevron; the name in the accent colour. Both crowd the week that task 67 made calm.

## Open questions

None.

## Scope changes

- **Session tracking** (the week card) gains: "Tapping an entry, a session or an activity, opens it in History (task
  68)."
- **Session tracking → Session history** gains: "The address names the entry shown (`/history?entry=<id>`; task 68), so
  the week card can open one and a reload keeps it; without one the page opens on the latest. The list scrolls to the
  entry it was opened with. One that no longer exists shows a message in the card's place. On an upright phone the list
  stands above the card."
- **Strava → Activities in the week** gains: "Tapping one opens its card in the history (task 68)."

## Plan

A small task (web only), so the plan is here.

**Approach.** The address feeds the page's existing `pickedId`, which becomes a `linkedSignal` on the `entry` parameter:
a signal that can be set, and starts again when its source changes. A pick sets it at once, as today, and then replaces
the address, so the card never waits for the router. The alternative, reading the picked entry from the address alone,
has one source of truth but makes every pick, filter and retry wait for a navigation.

**Changes**

- `home/week-card/week-card.html`, `week-card.ts`: each entry inside an `<a routerLink="/history" [queryParams]>`, in
  both places, with a 44 px minimum height.
- `history/history.ts`:
  - `pickedId` from `ActivatedRoute`'s `queryParamMap`; `pick` and `onDeleted` also navigate with `replaceUrl`.
  - `isGone`: an entry is asked for, both lists have loaded, and neither has it. `selected` is then null instead of the
    latest. It looks in the whole list, not the filtered one: a filtered-out entry is still replaced by the first listed.
  - `keepShown` leaves an entry that hasn't been found because its kind failed, so Try again can still show it.
  - The scroll: once, after the first render that has the asked-for row, never after a pick.
- `history/history.html`: the list shows without a selected entry; the message; the stacked layout below 40rem
  (`max-sm:`, the width at which `phone:` starts).
- `en.json`, `pl.json`: `history.notFound`.
- `history/CLAUDE.md`, `web/CLAUDE.md` (Start page), `project-scope.md`.

**Tests**

| Criterion    | Where                                                                                      |
| ------------ | ------------------------------------------------------------------------------------------ |
| AC-1         | `home.spec.ts`: the links' addresses and names, in both places                             |
| AC-2 to AC-8 | `history.spec.ts`: a new group that opens the page at an address; `scrollIntoView` stubbed, as jsdom has none |
| AC-9         | `e2e/week.spec.ts`: tap, details, row in view, reload, Back; on the iPad, then as a phone  |

**Order of work**

1. History opens the entry in the address (AC-2 to AC-4), then the one that is gone (AC-5) and the failures (AC-6).
2. The address follows a pick and a delete (AC-7, AC-8).
3. The week's links (AC-1).
4. The phone's layout, then the end-to-end test (AC-9).
5. The scope and the notes; then every web check.

**Deploy and risks.** Nothing to migrate or configure, and the API doesn't change. The main risk is the scroll: it must
move the list and not the page around it, which only a real browser shows, so AC-9 checks it on WebKit. The live session
screen isn't touched, so no iPad checklist run is due.
