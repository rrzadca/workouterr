# Measures

Loaded when you work on this folder. The conventions every feature shares are in `web/CLAUDE.md`.

- Measures (`src/app/features/measures/`, `/measures`): `Measures` shows `GET /api/body`, whole, and asks for it again
  after every add or delete, so the average is always the API's. It owns the data and the texts: `LatestCard` only shows
  them and says what was tapped (`LatestTileButton` is a tile that opens a list), and `EntriesDialog` (the last added
  entries of a kind, each with Delete) gets its entries as a signal, so the open list follows the next answer. The page
  keeps the last overview (`lastOverview`), so a delete after midnight doesn't empty the list; it closes the list when
  no entry is left or the load fails, and then sets the focus itself, as Safari doesn't focus a tapped button. It sends
  this device's date (`today`), read again on `visibilitychange` and after a change, so a page left open moves on to the
  new week.
- `AddWeightDialog`, `AddMeasuresDialog` and `DeleteEntryDialog` make their own calls (`BodyApi`) and close with true;
  `EntryDateField` is the date in both forms, a Signal Forms control over a native `<input type="date">` that shows its
  own error.
- The chart (task 72) has its own request, `GET /api/body/chart`, also made again after a change; `Measures` keeps the
  last answer (`lastChart`), so the old lines stay while another period loads, when a tap on them does nothing.
  `ChangesCard` holds the period's switch, the legend, the messages, the screen readers' table and the content of the
  box at the tapped date, which `ChangesChart` only places (content projection, `boxLeft`); `ChangesChart`, in its
  `@defer` block, is the only file of the app that imports ECharts (from `echarts/core`, only the parts used), so the
  library stays out of the first load. `chart-lines.ts` has each line's token, class and marker once, for the drawing,
  the legend and the box (both through `LineMarker`); `changes-format.ts` the pure parts (nearest date, axes, texts).
- Specs share `measures.testing.ts`: `untilAsked` waits for a request the page makes, as the harnesses wait for a stable
  page, which it isn't until the overview is answered. Specs keep the deferred block a placeholder
  (`DeferBlockBehavior.Manual`); only `changes-chart.spec.ts` runs ECharts.
