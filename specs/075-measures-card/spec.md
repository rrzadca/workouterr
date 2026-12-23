---
task: 73
status: approved
---

# 73. One card for the week's average weight and the last measures

## Why

The Measures page is opened to answer two questions: where do I stand, and how did I get there. Task 72's chart answers
the second. The first is spread over two cards, each half filled by a list of entries that is needed only to correct a
mistake. This task puts the answer in one card and moves the lists behind a tap.

The rows under the chart go for the same reason: they repeat the card above. Tasks 74 and 75 copy the chart's look, so
it is settled here first.

## Today

- **Weight card**: an "Add weight" button; a highlighted tile with the week, its average, the number of entries and the
  difference from the week before; the last five added weights, each with Delete.
- **Measures card**: an "Add measures" button; a tile per measure with its last value and date, or a dash; the last five
  added entries, each with Delete. The two cards stand side by side in landscape, one under the other in portrait and
  on a phone.
- **Delete** asks for a confirmation in a dialog. The page then asks the API for everything again.
- **Changes over time card**: the period's switch, the drawing, and a row per line with its marker, name, date, value and
  change. The rows show the latest values, or after a tap those up to the tapped date, which a vertical line marks. They
  are the only legend and the only place with real values. Screen readers get a table of every point.
- **The API**: `GET /api/body` answers the week, the last value of each measure and the last five entries of each kind.
- A measure's last value is the one with the latest date in **any** entry, so the entry behind a tile isn't always among
  the last five added.

## Behaviour

**The card**

- One card across the page's width, above the chart, titled "Latest" ("Ostatnie wyniki"), with two buttons, "Add weight"
  and "Add measures", which open today's dialogs.
- It holds the weight's highlighted tile, with everything it says today, and the four measures' tiles with their last
  value and its date. No list of entries.
- A week with no weight yet shows the last week that has one, labelled with its dates, as today.
- iPad in landscape: the weight's tile on the left, the four measures in one row beside it. iPad in portrait: the
  weight's tile over the whole width, the four measures in one row under it. Phone: the title, then the two buttons side
  by side, the weight's tile, and the measures two by two.
- Before the first weight, or the first measures, today's sentence stands in place of that kind's tiles.

**The lists**

- Tapping the weight's tile opens a dialog with the last five added weights. Tapping any measure's tile opens one with
  the last five added measures entries, whole, whichever tile was tapped.
- Each row has its values, its date and Delete with today's confirmation, which opens over the list.
- A tile that opens a list is a real button: it is reached with Tab, opened with Enter or Space, tells a screen reader
  its values and that it opens a list, and shows a small arrow.
- A measure never taken shows a dash, and is not a button.
- After a delete the list stays open without the entry, and an older one may move up into the fifth place. The card and
  the chart behind it follow. When the last entry goes, the dialog closes.
- If the page can't be loaded again after a delete, the dialog closes and the page says so with "Try again", as today.
- Closing the dialog returns the focus to the tile. If the tile is gone, it goes to that kind's Add button.

**The chart**

- The rows under the drawing go. In their place, one line of markers and names, which wraps when it doesn't fit, as with
  "Klatka piersiowa" on a phone. It names all five lines, always.
- A tap marks the nearest date with a point, as today, and opens a small box beside the vertical line: one row per line
  that has a value by then, with its marker, name, real value and change.
- The box's heading is the marked date. A value from an earlier date has its own date beside it. The weight stands for its
  week, so it has the week's title.
- The box stays inside the drawing at both ends of the chart and on a phone. No box shows until a tap; tapping the marked
  date again closes it, and so does another period, or a delete that
  leaves the date without a point.
- The table for screen readers stays, with every point. The box is hidden from them, as the drawing is.

## Acceptance criteria

**The card**

- **AC-1** Given weights and measures, then one card shows the week, its average, the number of entries and the
  difference, and each measure's last value with its date, and no list of entries is on the page. _(web unit test)_
- **AC-2** Given a current week without a weight, then the tile shows the last week that has one, with its dates. _(web
  unit test)_
- **AC-3** Given only weights, only measures or neither, then the missing kind has its sentence, the other its tiles, and
  both buttons are there. _(web unit test)_
- **AC-4** Given each Add button, when tapped, then its dialog opens; once an entry is saved, the card and the chart
  follow. _(web unit test)_

**The lists**

- **AC-5** Given the weight's tile, when it is tapped, then a dialog lists the last added weights, each with its value and
  date; given any measure's tile, then one lists whole measures entries. _(web unit test)_
- **AC-6** Given a tile that opens a list, then it is a button whose name has its values, and Enter and Space open the
  dialog. _(web unit test for the button and its name, end-to-end for the keys)_
- **AC-7** Given a measure never taken, then its tile shows a dash and is not a button. _(web unit test)_
- **AC-8** Given a list, when an entry is deleted and confirmed, then the list stays open without it, and the card and the
  chart follow. An entry already deleted elsewhere counts as deleted. _(web unit test)_
- **AC-9** Given a cancelled delete, then nothing is sent and the list is as it was; given a failed one, then the
  confirmation says so and the entry stays. _(web unit test)_
- **AC-10** Given a list with one entry, when it is deleted, then the dialog closes and the card has that kind's
  sentence. _(web unit test)_
- **AC-11** Given a delete after which the page can't be loaded, then the dialog closes and the page offers "Try again".
  _(web unit test)_
- **AC-12** Given a closed list, then the focus is on its tile, or on that kind's Add button when the tile is gone; after a
  delete it stays inside the list's dialog. _(end-to-end)_

**The chart**

- **AC-13** Given points, then the legend names every line with its colour and marker, and no value stands under the
  chart. _(web unit test)_
- **AC-14** Given a tapped date, then the box shows each started line's value up to it, its change, and its own date when
  that is earlier; a line that hasn't started is left out. _(web unit test)_
- **AC-15** Given an open box, when the marked date is tapped again, the period changes or a delete leaves the
  date without a point, then the box closes; when another date is tapped, it moves there. _(web unit test)_
- **AC-16** Given a tap at either end of the chart, on the iPad and on a phone, then the whole box is inside the card.
  _(end-to-end)_
- **AC-17** The table for screen readers still has every point, and the box is hidden from them. _(web unit test)_
- **AC-18** The page still doesn't jump when the drawing arrives. _(end-to-end, today's test)_

**Whole flow**

- **AC-19** Given a new user who adds weights and measures, then they see the week's average and the last measures, open
  both lists, delete a mistyped entry, and see the real values after a tap on the chart: in English and the light theme,
  and in Polish and the dark one, on an iPad-sized and a phone-sized viewport. _(end-to-end)_
- **AC-20** The API, its contract and its tests are unchanged. _(API tests, OpenAPI check)_
- **AC-21** The tiles look like something to tap, and the box can be read under a finger, in both themes. _(manual check:
  judged by eye)_

## Out of scope

- Editing an entry, and a list of every entry.
- Making the drawing take any lines and moving it out of `measures/`: task 74.
- The chart's periods, colours, axes and calculations.
- Accepted: a weight dated after the current week (the user travelled back over midnight) waits for its week, as today. If
  it is the only one, the card says "No weight yet" and it can't be deleted until then.

## Decisions

- 2026-12-23 (the plan): one card above the chart; both lists move into dialogs opened from the tiles; the rows under the
  chart go, replaced by a line of names and a box at the tapped date; the screen readers' table stays.
- 2026-12-23 (the plan): this replaces two decisions of task 72: the rows as the legend (Q10), and no floating box, as it
  covers the lines (Q9). The box covers some of them only while it is open.
- 2026-12-23, Q1: the dialogs list the last five added entries, with no API change: a typing mistake is mostly seen at
  once, on the tile. Accepted: an older mistake can't be corrected, even when a tile shows it. Rejected for now: every
  entry, by date (a new endpoint with paging); nothing here stands in its way.
- 2026-12-23, Q2: every measure's tile opens the same list of whole entries, as an entry is deleted whole. A measure never
  taken shows a dash and is not a button. Rejected: only the entries with that measure (Delete would remove values the
  list doesn't show); a dash that opens the list.
- 2026-12-23, Q3: the list stays open after a delete and closes when the last entry goes. Rejected: always closing (a
  second mistake means opening it again); staying open when empty.
- 2026-12-23, Q4: before a kind's first entry, today's sentence stands in place of its tiles. Rejected: tiles with dashes,
  which explain nothing.
- 2026-12-23, Q5: the weight beside the measures in landscape and above them in portrait; on a phone the buttons under the
  title, side by side. The card is titled "Latest" / "Ostatnie wyniki". Rejected: the weight above at every size (a mostly
  empty strip in landscape); "Weight and measures" (nearly the page's title).
- 2026-12-23, Q6: the box shows each line's last value up to the tapped date, with its own date when earlier. Rejected: only
  the lines with a point on that date (measures not taken on a Saturday would never show beside the weight).
- 2026-12-23, Q7: no box until a tap; a tap on the marked date closes it. Rejected: open on the latest date from the start,
  over the lines' newest end.
- 2026-12-23, Q8: the legend always names all five lines, so it doesn't move with the period. Rejected: only the drawn ones.

## Open questions

None.

## Scope changes

Applied when built.

**`project-scope.md`, Body measures**

- "Each card lists its last five added entries…" becomes: one card holds the week's average and the last measures; a tap on
  a tile opens the last five added entries of that kind, each with Delete; still no editing.
- "The weight follows each week's average, as on the Weight card" names the new card.
- Changes over time: "under the two cards" becomes "under the card"; "Under the chart, a row per line…" becomes the line of
  names and the box; "the other two cards still work" becomes "the card above still works".

**`web/CLAUDE.md`, Measures**: the card, the two lists, the box and the legend.

## Plan

A small task (web only), so the plan is here.

**Approach**

- **The page stays the owner of the data.** `Measures` keeps both requests and turns the overview into texts, as today. A
  new `LatestCard` only shows them and says which button or tile was tapped. A new `EntriesDialog` gets the entries as a
  **signal**, not a copy, so the open list follows the page's next answer.
- **The page keeps its last overview**, as it keeps `lastChart`. A resource forgets its value when its request changes, and
  the first delete after midnight asks for a new `today`: without this the open list would be empty for a moment, and close.
- **One rule closes the list**: the page has answered with no entries of that kind, or has failed to load (AC-10, AC-11).
- **The box is our own HTML**, inside `ChangesChart`, not ECharts' tooltip. That one is built from an HTML string, outside
  Angular's templates, Transloco and the tokens, and would add another part of ECharts to the download. `ChangesCard` writes
  the box's content and passes it in (content projection); `ChangesChart` only places it, as it alone knows where a date is
  in pixels (`convertToPixel`). Taps go through the box to the drawing (`pointer-events-none`).

**Changes** (in `features/measures/` unless said)

- `latest-card/` (new): the title, the two buttons, the tiles or the sentences. A tile that opens a list is a `<button>` with
  `aria-haspopup="dialog"` and a chevron, its name read from its content. The measures become a `<ul>`: a `<dl>` can't hold
  buttons around its terms.
- `entries-dialog/` (new): today's rows, moved from `measures.html`, and a Close button. It opens `DeleteEntryDialog` over
  itself and tells the page when an entry is gone. When the deleted row leaves with the focus, the focus goes to the list.
- `measures.ts`, `measures.html`: the two cards and the entries' template go; the last overview is kept; after a list closes,
  the focus goes to its tile, or to the Add button when the tile is gone. Set here, as Safari doesn't focus a tapped button, so
  the dialog can't know where to return.
- `changes-card/`: the rows become the legend; the box's content; a second tap on the marked date, or another period, clears
  it.
- `changes-chart/`: ECharts draws in an inner element, with the box beside it; the box is placed again after a resize.
- `changes-format.ts`: `boxLeft`, a pure function: beside the line, on the side with more room, never past either edge.
- `en.json`, `pl.json`: the card's title, the dialogs' titles and Close in; `changes.values`, "Last added" and other unused
  keys out.
- `web/CLAUDE.md` (Measures) and `project-scope.md`, as under Scope changes.

**Tests**, each written first and seen failing

| Criterion     | Where |
| ------------- | ----- |
| AC-1 to AC-4  | `measures.spec.ts`: today's tests of the two cards, changed to the one |
| AC-5 to AC-7  | `measures.spec.ts`: a new test per kind of tile; the keys in `e2e/measures.spec.ts` |
| AC-8 to AC-11 | `measures.spec.ts`: today's delete tests, through the dialog; new ones for the last entry, a failed load, and a delete after midnight |
| AC-12         | `e2e/measures.spec.ts`: a new test, as focus needs a real browser |
| AC-13 to AC-15, AC-17 | `changes-card.spec.ts`: the tests of the rows become the legend's and the box's |
| AC-16         | `changes-format.spec.ts` for `boxLeft`; `e2e/measures.spec.ts` compares the box's edges with the card's |
| AC-18, AC-19  | `e2e/measures.spec.ts`: today's three tests, changed; the Polish one gets the phone's size too |
| AC-20         | `dotnet test`, and no change under `contracts/` |
| AC-21         | Screenshots in both themes, on the iPad's and the phone's size, for the owner to judge |

**Order of work**, each step ending green

1. The lists: `EntriesDialog`, opened from today's two cards by tiles that become buttons; the lists leave the page.
2. The card: `LatestCard` in place of the two, with its three layouts.
3. The chart: the legend and the box in place of the rows.
4. The end-to-end tests, changed along with each step above, gain the focus and the box's edges.
5. The scope and the notes; every web check, `npm run e2e` and `dotnet test`; the screenshots.

**Deploy and risks.** Nothing to migrate or configure, and older clients are unaffected. Two things to watch: the box's five
rows must fit the drawing's height (256 px) with a date under each name, on a phone in Polish; and the focus on a real iPad,
which Playwright's WebKit only comes close to. The session screen isn't touched, so no iPad checklist run is due.
