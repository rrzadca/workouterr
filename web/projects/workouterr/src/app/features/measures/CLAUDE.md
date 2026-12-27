# Measures

Loaded when you work on this folder. The conventions every feature shares are in `web/CLAUDE.md`.

- Measures (`src/app/features/measures/`, `/measures`): `Measures` shows `GET /api/body`, whole, and asks for it again
  after every add or delete, so the average is always the API's. It owns the data and the texts: `LatestCard` only shows
  them and says what was tapped (`LatestTileButton` is a tile that opens a dialog), and `EntriesDialog` (the last added
  entries of a kind, each with Delete) gets its entries as a signal, so the open list follows the next answer. The page
  keeps the last overview (`lastOverview`), so a delete after midnight doesn't empty the list; it closes the list when
  no entry is left or the load fails, and then sets the focus itself, as Safari doesn't focus a tapped button. It sends
  this device's date (`today`), read again on `visibilitychange` and after a change, so a page left open moves on to the
  new week.
- `AddWeightDialog`, `AddMeasuresDialog`, `AddFtpDialog` and `DeleteEntryDialog` make their own calls (`BodyApi`) and close with true;
  `EntryDateField` is the date in every form, a Signal Forms control over a native `<input type="date">` that shows its
  own error.
- The chart (task 72) has its own request, `GET /api/body/chart`, for 3 months at first (task 82), 1 year or "All" (task 95), also made again after
  a change; `Measures` keeps the last answer (`lastChart`), so the old lines stay while another period loads, when a tap
  on them does nothing.
  `ChangesCard` puts it on the shared `ChartCard` (`features/charts/CLAUDE.md`); `chart-lines.ts` has the five lines,
  each with its look and width. It hands on those five alone: the answer has `weightTrend` too, and `ChartCard` would take
  it for a line. The trend is drawn by its `changePercent` and written in kg.
- The FTP (task 78): a tile and `FtpCard`, both only once the overview has `latestFtp`; an API without it gives neither.
  `FtpCard` makes its own request, so without a result nothing is asked, and asks again when the page counts `revision`
  up, after every change: a weight's too, as it can change a W/kg. It offers 1 year and "All", and opens on
  1 year (task 94). It draws W/kg, so it leaves out results without one (no weighing on their date), and has its own message when
  a period has only those (task 85). The Latest card has a column a tile (`columnsClass`), and two on a phone; `e2e/measures.spec.ts` checks
  the rows and that no value is cut.
- The BMI (task 88): `BmiTile` is a `LatestTileButton` with a value (task 105), a link to `/settings` without a height, and
  plain content without a weight (`hasHeight` tells which hint). An API without `hasHeight` gives no tile. The tile opens
  `BmiDialog`, which keeps what it opened with, unlike `EntriesDialog`: the page hands it texts, not a signal. Its kilograms
  are the API's (`normalWeight`; an API without it gives the ranges alone). `bmi-ranges.ts` repeats the limits of the API's
  `BmiRules` for the reader, and its spec holds them to `contracts/domain-cases/bmi.json`. The first focus is the title
  (`cdkFocusInitial`), or a phone would open the dialog scrolled to Close; only the end-to-end test can check it, as the
  CDK finds nothing focusable in jsdom. The measures have neither a tile nor a list (task 104): a wrong value is
  corrected by adding the right one on the same date. The page reads `recentMeasures` only to know whether the chart has
  anything to show (`hasEntries`); the API still sends and deletes the entries, for older clients.
- `AddFtpDialog` also takes that day's weight (task 83), filled in from `GET /api/body/weights?date=`, an `httpResource`
  on the form's date. One `effect` writes it with the field's `reset(value)`, which leaves the field not `dirty`; so
  `dirty` and not empty means the user's own weight, which is never replaced. A new date empties a filled-in weight before
  the answer comes, so a quick Save can't store another day's. `EntryView.ftpResults` holds the results that go with a
  weight: `DeleteEntryDialog` names them and sends their IDs.
- Specs use `core/testing/page.testing.ts`, shared with the Progress page's: `untilAsked` waits for a request the page
  makes, as the harnesses wait for a stable page, which it isn't until the overview is answered.
