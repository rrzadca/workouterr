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
- The charts of the weight and of the measures (task 107; one until then): `WeightChartCard` and `MeasuresChartCard`, on the
  shared `ChartCard` (`features/charts/CLAUDE.md`), only show what the page gives them. The page calls `bodyChart(today)`
  (`body-chart.ts`) once for each: its period (3 months at first, 1 year or "All"), its request to `GET /api/body/chart` and its
  last answer, so the old lines stay while another period loads, when a tap on them does nothing. The page makes the
  requests, not the cards, which are there only once the overview has answered. Both ask for the same address, on the same
  period with the very same one: a spec matches two requests (`expectCharts`), not one. After a change both ask again.
- That answer has every line and `weightTrend`, and each card hands on its own lines alone, as `ChartCard` would take the rest
  for lines too. The weight, its axis and its trend are drawn by `value` (kg), as the measures (cm); `changePercent` is only
  written. The trend's own `changePercent` is unused, but open tabs still draw by it. `chart-lines.ts` has the lines' looks;
  `chart-cards.testing.ts` renders either card for its spec.
- The FTP (task 78): a tile and `FtpCard`, both only once the overview has `latestFtp`; an API without it gives neither.
  `FtpCard` makes its own request, so without a result nothing is asked, and asks again when the page counts `revision`
  up, after every change: a weight's too, as it can change a W/kg. It offers 1 year and "All", and opens on
  1 year (task 94). It draws W/kg, so it leaves out results without one (no weighing on their date), and has its own message when
  a period has only those (task 85). The Latest card has a column a tile (`columnsClass`), and two on a phone; `e2e/measures.spec.ts` checks
  the rows and that no value is cut.
- The BMI (task 88): `BmiTile` is a `LatestTileButton` with a value (task 105), a link to `/settings#body-details` without a height, and
  plain content without a weight (`hasHeight` tells which hint). An API without `hasHeight` gives no tile. The tile opens
  `BmiDialog`, which keeps what it opened with, unlike `EntriesDialog`: the page hands it texts, not a signal. Its kilograms
  are the API's (`normalWeight`; an API without it gives the ranges alone). `bmi-ranges.ts` repeats the limits of the API's
  `BmiRules` for the reader, and its spec holds them to `contracts/domain-cases/bmi.json`. The first focus is the title
  (`cdkFocusInitial`), or a phone would open the dialog scrolled to Close; only the end-to-end test can check it, as the
  CDK finds nothing focusable in jsdom. The measures have neither a tile nor a list (task 104): a wrong value is
  corrected by adding the right one on the same date. The page reads `recentMeasures` only to know whether their chart has
  anything to show (`hasMeasures`, as `hasWeights` for the weight's: an empty period can't tell); the API still sends and deletes the entries, for older clients.
- `AddFtpDialog` also takes that day's weight (task 83), filled in from `GET /api/body/weights?date=`, an `httpResource`
  on the form's date. One `effect` writes it with the field's `reset(value)`, which leaves the field not `dirty`; so
  `dirty` and not empty means the user's own weight, which is never replaced. A new date empties a filled-in weight before
  the answer comes, so a quick Save can't store another day's. `EntryView.ftpResults` holds the results that go with a
  weight: `DeleteEntryDialog` names them and sends their IDs.
- Specs use `core/testing/page.testing.ts`, shared with the Progress page's: `untilAsked` waits for a request the page
  makes, as the harnesses wait for a stable page, which it isn't until the overview is answered.
