---
spec: spec.md
status: approved
---

# Plan: 121. History as weeks

## Approach

- Both lists load whole. A pure function turns them into weeks grouped by month, and the page draws only the first ones.
- An `IntersectionObserver` watches an empty element under the last week. When it comes within about a screen of view, more weeks are drawn, until it is out of reach again or the history ends. Turning the iPad triggers it too.
- Each addition reaches at least the next week with an entry, so Tab always has somewhere to go.
- Weeks once drawn stay drawn. Rejected: the CDK's virtual scroll, which wants rows of one height and breaks Tab and the sticky month names.
- Safari may not hold the scroll by itself when something above changes, so the page does: it notes the top week and its offset before a filter or a new week, and restores them after.

## Changes

- **API**: `SessionResponse` gets `WeightLifted`, a decimal, always sent, optional in the document. `From` sums the logged weight × reps in memory; the list keeps its SQL sum. No migration. Through `api-change`.
- **Shared week row**: `features/week/week-row/` (new) takes the days, buttons, ticks and phone list out of `week-card.html`, with an input for the weekdays' names. `week.ts` and the entry's texts move beside it.
- **Speed**: `weekDays` searches every entry for each day and makes three date formats per day. With ten years drawn that is slow, so entries are grouped by day once and the formats are shared.
- **`history/history-weeks.ts`** (new, pure): the weeks from the current (or a later entry's) to the first entry's, by their Thursday's month. It replaces `byMonth`.
- **`history.ts` / `.html`**: the card, the sticky weekdays and months, the filter, the notices, the dialog, the address (`replaceUrl`) and the focus afterwards. It no longer loads the exercises.
- **`PageDate`** moves out of `home/`, so History follows the date as the start page does.
- **Details dialog**: the "Weight lifted" line, with its texts in both languages.
- **Removed**: `ActivityCard`, the old rows' formatting, and texts nothing else uses.
- **Docs**: `project-scope.md`, `history/CLAUDE.md`, `web/CLAUDE.md`, `api/CLAUDE.md`, `docs/design/README.md`.

## Tests

Each is written first and seen failing. `history.spec.ts` is rewritten with a stand-in observer, as jsdom has no layout. The end-to-end tests run on
Safari's engine, on an iPad both ways, and resized to a phone. `e2e/week.spec.ts` and `e2e/page-frame.spec.ts` are adapted to the new page.

| Criterion                  | Test                                                                   | Where                                    |
| -------------------------- | ---------------------------------------------------------------------- | ---------------------------------------- |
| AC-1 to AC-3               | The weeks, their months and the years in the months' names             | `history-weeks.spec.ts` (new)            |
| AC-4                       | The shared row; the start page's specs unchanged                       | `week-row.spec.ts` (new), `home.spec.ts` |
| AC-5                       | A fully ticked week's dates as its heading                             | `history.spec.ts`                        |
| AC-6                       | An empty week's height                                                 | `e2e/history.spec.ts`                    |
| AC-7                       | Adding weeks and the end; the real heights                             | `history.spec.ts`, `e2e/history.spec.ts` |
| AC-8 to AC-11              | Turning the iPad, the place kept, what stays on screen, Tab over a gap | `e2e/history.spec.ts`                    |
| AC-12                      | The owner scrolls the whole history on the iPad                        | by hand                                  |
| AC-13, AC-15, AC-16, AC-18 | The dialog and the address                                             | `history.spec.ts`                        |
| AC-14                      | An old entry's address; the real scroll                                | `history.spec.ts`, `e2e/history.spec.ts` |
| AC-17                      | The same place and the focus after closing                             | `e2e/history.spec.ts`                    |
| AC-19                      | After an edit; the place                                               | `history.spec.ts`, `e2e/history.spec.ts` |
| AC-20 to AC-23             | Moved, deleted, failed and gone entries                                | `history.spec.ts`                        |
| AC-24                      | The filter; the place                                                  | `history.spec.ts`, `e2e/history.spec.ts` |
| AC-25 to AC-28             | Empty, failures, the date moving on                                    | `history.spec.ts`                        |
| AC-29                      | 44 px                                                                  | `e2e/control-sizes.spec.ts`              |
| AC-30                      | The whole flow, iPad and phone                                         | `e2e/history.spec.ts`                    |
| AC-31                      | The weight lifted in the answers                                       | `SessionEndpointTests.cs`                |
| AC-32                      | The weight lifted in the dialog                                        | `entry-details-dialog.spec.ts`           |

## Order of work

Every step ends with every check passing.

1. The API field, the contract and the client (AC-31), then the dialog's line (AC-32).
2. The shared week row and the faster `weekDays`, with the start page unchanged (AC-4).
3. The pure weeks (AC-1 to AC-3).
4. The new page: weeks, scrolling, filter, loading and failures; in the same step the dialog and the address, so no entry is ever unreachable.
5. Changes, focus and the date moving on.
6. The end-to-end tests, the removals, the docs, then every check on both sides.

## Deploy and risks

- Nothing to migrate or configure. The API and the page deploy together; an old tab ignores the new field.
- **Main risk: a very old entry's address** draws every week down to it, perhaps 500 rows. I measure that with 1,500 entries in step 6; if it is slow, off-screen weeks get `content-visibility`, which needs its own check that the scroll doesn't jump.
- **Second risk: the start page**, as its card is taken apart. Its tests must pass without edits, apart from import paths.
- The live session screen isn't touched, so no `/ipad-check` run is due.
