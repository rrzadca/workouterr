# History

Loaded when you work on this folder. The conventions every feature shares are in `web/CLAUDE.md`.

- `History` (`/history`, task 121): the finished sessions (`GET /api/sessions`) and the stored activities (`GET
/api/activities` without dates, so all of them) as weeks by month, each a `WeekRow` (`features/week/`, shared with the
  start page's card: a change to it changes both). Online only.
- The weeks are pure: `historyEntries` (`history-entries.ts`; latest first, by local date, then by start) and `historyWeeks`,
  `weeksByMonth` and `drawnWeekCount` (`history-weeks.ts`). Each week holds only its own entries, so drawing one never
  searches the whole history. Formats come from `dayFormat` (`core/utils/week.ts`), which makes each once.
- Drawing: both lists are whole, and scrolling only draws more (`drawnDownTo`, a Monday). An `IntersectionObserver` watches
  the line under the last week, a screen ahead; a new one is made after every addition, as an observer reports only a change,
  and a new one reports at once. The drawn weeks always end with one that has an entry, so Tab has somewhere to go. Weeks once
  drawn stay: no virtual scroll. 1,500 entries over ten years, all drawn, took 1.5 s and scrolled at full speed (2026-12-31, WebKit on a
  Mac), so the rows have no `content-visibility`.
- Place: Safari doesn't hold the scroll when something above changes, so the page notes the week at the top and its offset (an
  `effect`, which runs before the template is updated) and puts it back (an `afterRenderEffect`) whenever `weeks` changes.
  `overflow-anchor: none` keeps other browsers from doing it twice. The height of the sticky weekdays and month name is the
  list's `scroll-padding-top`, which that code reads: change all three together.
- Loading: each list is loading, loaded or failed (`loadState`), and the page waits until neither is loading. One failed: the
  other shows with a notice and no filter; Try again asks only for what failed. Failed sessions with no activities are the
  page's error. The page doesn't ask for the exercises: the dialog does.
- The address names the entry whose dialog is open (`askedId`, set at once, then `navigate` with `replaceUrl`). An entry that
  wasn't tapped is opened from it once the lists have it, and scrolled to. On Back the dialog closes before the router
  follows, so the page must not navigate then (`location.path()` already differs from `router.url`).
- After a session's change the sessions and the active plan are asked for again under the dialog; a deleted entry leaves at once. The
  focus returns to the entry, else to the heading of the week it was tapped in, else to the list, also when the answer comes
  after the dialog closed (`focusedEntry`).
- `SessionDetails` (`session-details/`, an attribute on the dialog's own `<section>`) and `ActivityDetails`
  (`activity-details/`) load nothing; the dialog shows them, with `ActivityRecording` (`features/activities/`, the map and the charts; its `CLAUDE.md` and `features/charts/CLAUDE.md`) in the activity's slot
  between the values and the source when the details say `hasRecording` (task 124). It loads and fails alone. `history-format.ts` holds what the session's part writes (dates in the
  session's own time zone, durations, the weight lifted, mark badges, each exercise's logged sets against its target). An
  activity's values come from `features/activities/`, which leaves out what is missing or would read 0; so does its link to
  Strava (`StravaActivityLink`), shown only with a `stravaActivityId`.
- `SessionEditorDialog` edits the logged sets, targets, marks, notes and the start and finish times, which
  `core/utils/zoned-time.ts` shows and reads on the clock of the session's time zone (a field left untouched keeps its
  exact moment); it saves with `SessionApi.save` on the shown version, and a 409 offers to save over the other version or
  to show it. `DeleteSessionDialog` deletes with `SessionApi.discard`; its 409 shows the other version. After every
  change the page calls `ActivePlanService.reload()` (the rotation).
- `DeleteActivityDialog` (task 131) deletes an activity with `ActivityApi.delete` (`features/activities/`): no version, so no
  409, and one that was gone already counts as deleted. The page then asks only for the activities.
- `EntryChangesDialogs` opens all three with their messages and tells the caller `changed` (with the session) or `deleted`.
  Provide it in the component that shows the entry: the dialog it opened closes with that component.
- `openEntryDetails` opens the dialog, for both pages: `lg` for an activity the list says has a recording, else `md`. With a recording
  the dialog's width is a share of the screen's, by the class `with-recording` and a rule in `styles/rad-theme.css` on radinf-ui's own box (task 126: the one
  exception to its tokens; `e2e/activity-map.spec.ts` measures it), and it is also always as high as the screen allows (`h-dvh`): it is centred, so growing when the charts come would move the values.
- `EntryDetailsDialog` (`entry-details-dialog/`, task 120): a session or an activity over the page it was tapped on (this one or the
  start page). It takes the ID, the kind and the name (the title while it loads), loads the rest itself (`loadExerciseLists`) and reports `changed`, `deleted` or `notFound` through `onChange` while it is open. Its host is at
  most as high as radinf-ui's dialog box allows, so the box never scrolls: only `[data-part="details"]` does, between the
  title (which takes the first focus, `cdkFocusInitial`) and the footer. The other dialogs scroll whole.
- `history.spec.ts` has a stand-in observer, as jsdom has no layout: heights, scrolling, the kept place and Tab are
  `e2e/history.spec.ts`'s. Specs tap an entry and Try again on the element itself: a harness waits for the page to be stable, so
  for the request that tap sends.
- `e2e/history.spec.ts`: a mark edited here changes the next session's target; a weight and time set logged in a session
  is edited here (with its target, so the next session's target shows the edit was saved); an imported activity shows its
  details with Delete but no Edit, a session beside it still opens its editor, and a deleted activity stays gone after a reload.
