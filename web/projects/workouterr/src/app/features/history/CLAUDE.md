# History

Loaded when you work on this folder. The conventions every feature shares are in `web/CLAUDE.md`.

- `History` (`/history`): the finished sessions (`GET /api/sessions`) and the stored activities (`GET /api/activities`
  without dates, so all of them) in one list by month, beside the chosen entry's card. Online only.
- The list (`history-entries.ts`, pure): `HistoryEntry` is a session or an activity with its `day` (midnight UTC of its
  local date). Sorted by `day` first and only then by start, latest first: by the moment alone, two time zones around
  the turn of a month would show a month's heading twice. `byMonth` makes its three `Intl.DateTimeFormat`s once for the
  whole list: an archive holds over a thousand entries, and making one per row is slow.
- Every row has an icon, a session's the `dumbbell` (as in the week card), hidden from screen readers as the row's text
  tells the kinds apart; the row's `kind` decides how its values are laid out (an activity's wrap).
- Loading: sessions and activities each are loading, loaded or failed (`loadState`), and the page waits until neither is
  loading. Sessions count as loaded only with both exercise lists (archived ones too, for metrics and steps). One failed:
  the other is listed with a notice and no filter; Try again asks only for what failed. Failed sessions with no
  activities to list are the page's error.
- The filter (All / Sessions / Activities, the radio group stand-in) shows only for a user with activities, and opens on
  All every time. `keepShown` pins the entry on screen before a filter, a retry or an edit changes the list around it, so
  the card never jumps unless its entry is filtered out.
- The address names the entry (`?entry=<id>`; none: the latest). `pickedId` is a `linkedSignal` on it: `show` (a pick, a
  delete) sets it at once, then navigates with `replaceUrl`, so the card never waits for the router and Back leaves in
  one step. An ID in neither list (`isUnlisted`) is gone when both lists loaded (`isGone`: a message, nothing selected);
  when one failed the latest shows instead, and `keepShown` leaves the ID alone so Try again can still bring the entry.
- The list scrolls once, to the entry the page was opened with (`entryToReveal`, in an `afterRenderEffect`), never after
  a pick. jsdom has no `scrollIntoView`: the spec stubs it, and `e2e/week.spec.ts` checks the real one.
- Layout: the list beside the card; on an upright phone (`max-sm:portrait:`) above it, at most 40% of the height.
  The page is in `PageLayout` with `[scrolls]="false"`: the list and the card scroll, not the box around them.
- A session's card is in the page: `GET /api/sessions/{id}`, keyed on the ID alone, as the list loads again after every
  change, and not asked while an activity is shown. Its exercises are `SessionDetails`
  (`session-details/`, an attribute on the card's own `<section>`; it loads nothing), shared with the details dialog.
  `history-format.ts` holds what it and the session rows write (dates
  in the session's own time zone, durations, stats, mark badges, each exercise's logged sets against its target).
- An activity's card (`activity-card/`) loads `GET /api/activities/{id}` itself and is read only; a 404 (removed by a
  sync or a new import meanwhile) says it is no longer stored. What is under its name is `ActivityDetails`
  (`activity-details/`, loads nothing), shared with the details dialog. Its values come from `features/activities/`, which leaves
  out what is missing or would read 0.
- `SessionEditorDialog` edits the logged sets, targets, marks, notes and the start and finish times, which
  `core/utils/zoned-time.ts` shows and reads on the clock of the session's time zone (a field left untouched keeps its
  exact moment); it saves with `SessionApi.save` on the shown version, and a 409 offers to save over the other version or
  to show it. `DeleteSessionDialog` deletes with `SessionApi.discard`; its 409 shows the other version. After every
  change the page calls `ActivePlanService.reload()` (the rotation).
- `SessionChangesDialogs` opens both with their messages and tells the caller `changed` (with the session) or `deleted`.
  Provide it in the component that shows the session: the dialog it opened closes with that component.
- `EntryDetailsDialog` (`entry-details-dialog/`, task 120): a session or an activity over another page (the start page's
  week). It takes the ID, the kind and the name (the title while it loads), loads the rest itself (`loadExerciseLists`,
  shared with the page) and reports `changed`, `deleted` or `notFound` through `onChange` while it is open. Its host is at
  most as high as radinf-ui's dialog box allows, so the box never scrolls: only `[data-part="details"]` does, between the
  title (which takes the first focus, `cdkFocusInitial`) and the footer. The other dialogs scroll whole.
- Specs click Try again and the filter on the element itself: a harness waits for the page to be stable, so for the
  request that click sends.
- `e2e/history.spec.ts`: a mark edited here changes the next session's target; a weight and time set logged in a session
  is edited here (with its target, so the next session's target shows the edit was saved); an imported activity shows its
  details with no Edit or Delete, and a session beside it still opens its editor.
