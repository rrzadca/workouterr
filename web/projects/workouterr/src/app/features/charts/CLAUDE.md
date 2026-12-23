# Charts

Loaded when you work on this folder. The conventions every feature shares are in `web/CLAUDE.md`.

The chart of changes since the start of a period, shared by the Measures (task 72) and Progress (task 74) pages. A page
makes the request, keeps the last answer while another period loads, and gives the lines and the texts of a point.

- `ChartCard` is the whole card: the period's switch, the legend, the messages, the screen readers' table and the box at
  the tapped date. What a page projects into it shows when there is no line at all (`hasLines`). It forgets the tapped
  date when another period is picked, and ignores taps while its points load. `isTall` makes room for six rows in the
  box: check the box stays inside the drawing on a phone (`expectBoxInsideCard`, `e2e/charts.ts`) before adding more.
- `ChangesChart`, in the card's `@defer` block, is the only file of the app that imports ECharts (from `echarts/core`,
  only the parts used), so the library stays out of the first load. It draws the lines and places the box (content
  projection, `boxLeft`). Its lines can change while it is on screen, so it replaces the series (`replaceMerge`): merged,
  a line taken away would stay drawn.
- `line-looks.ts` has the six looks: token, class and marker, for the drawing, the legend and the box (both through
  `LineMarker`). A new colour must stay apart from every other in both themes, for colour-blind users too.
- `changes-format.ts` has the pure parts (nearest date, axes, texts).
- The legend is the one place with every name whole, so a long one wraps there; in the box it is cut.
- Specs of a card keep the deferred block a placeholder and put a fake drawing in it (`charts.testing.ts`); only `changes-chart.spec.ts` runs ECharts.
