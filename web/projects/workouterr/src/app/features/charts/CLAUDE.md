# Charts

Loaded when you work on this folder. The conventions every feature shares are in `web/CLAUDE.md`.

Two drawings: the chart of lines over a period, shared by the Measures (task 72) and Progress (tasks 74, 75 and 91) pages, and the
chart of an activity's recording over its time (task 124; the last section). For the first, a page makes the
request, keeps the last answer while another period loads, and gives the lines, their scale and the texts of a point.

- `ChartCard` is the whole card: the period's switch, the legend, the messages (an empty period's can be the
  page's own, `emptyPeriod`), the screen readers' table and the box at the marked date, tapped or hovered. What a page projects into it shows when there is no line at all (`hasLines`), except an element marked `chartHint`, under the subtitle. `describeDay` adds rows under the lines in the box, and `isInTable` picks the dates of the table, whose caption is then the page's (`texts.table`): the fitness chart has a point a day (task 91). It forgets the marked
  date when another period or a year is picked, and opens no box while its points load. `isTall` makes room for seven rows in the
  box: check the box stays inside the drawing on a phone (`expectBoxInsideCard`, `e2e/charts.ts`) before adding more.
- `chart-drawing.ts` is the only file that imports ECharts' code (from `echarts/core`, only the parts used), with the look both drawings
  share. Only the two drawings import it, each in a `@defer` block, so the library stays out of the first load.
- `LinesChart`, in the card's `@defer` block, draws the lines and places the box (content
  projection, `boxLeft`). Its lines can change while it is on screen, so it replaces the series (`replaceMerge`): merged,
  a line taken away would stay drawn.
- A mouse or a trackpad opens the box by hovering, a finger or a pen by tapping (task 79). `LinesChart` tells them apart by
  the event's `pointerType` (`dateHovered`, `datePicked`), and for a click by its press's (`pointerdown`): after a tap,
  WebKit can call the click a mouse's. A mouse's click does nothing. `ChartCard` keeps one marked date for both, so a
  hover takes over a tapped box. In end-to-end tests use `tapChart` and `hoverChart`: Playwright's `click` is a mouse's.
- The lines are smooth curves (`smoothing`, task 86), all with the same strength; the bars aren't. ECharts keeps a curve between
  the two points it joins, and `lines-chart.spec.ts` checks it on the drawn path, so an update that overshoots fails there.
- A line with `isBars` (the total of all rides, task 76) is drawn as bars behind the others, and is a line like them in
  the legend, the box and the table; the page puts it first and gives it `barLook`. With bars the date axis gets half a
  week, month or year of room at each end (`dateAxis`, `halfSpan`), so the end bars are whole; `containShape` is off, or ECharts would add
  its own room to it.
- `chart-periods.ts` has `usualPeriods`, the two `ChartCard` offers unless its `periods` input says otherwise. There is no usual
  first one: each chart names what it opens on (task 94), with no default to forget it behind. `ALL` is on
  the charts with periods but no select of years: the three Measures ones (tasks 78, 95 and 107) and fitness (task 96).
- `ChartScale` (`chart-line.ts`) is what the points measure: how high each is drawn, the axis and its labels, the text of a
  change or null, and what a point stands for (`pointSpan`). `chart-format.ts` has the seven: `weightScale` and `measuresScale` (kg and cm around the values, at least 4, with the change as a text; task 107), `volumeScale` (kg from 0, with the change as a text), `weightLiftedScale` (the same without a change; task 129),
  `distanceScale` (km from 0, of weeks, months or years) and `ftpScale` (W/kg around the results, at least 0.5, task 85). The axes around values share `axisAround`, worked out in
  whole tenths or hundredths, as decimals would move an end by a step. `loadScale` (no unit, always with 0, below it when a value is) is the fitness chart's. Without a change, the box and the table have no such column.
  `pointSpan` decides the labels of the date axis: months are at least 28 days apart, or ECharts writes one several times.
  Years are all given to it (`customValues`), as its own steps skip some that fit; `hideOverlap` drops those that don't.
- `years`, oldest first as the API gives them, puts a select of calendar years beside the switch (task 92; the Progress page's
  two volumes and distances, not its fitness since task 96); `yearOptions` alone turns them round, so the latest comes first after "Year" (task 94). While `year` has one, the switch
  shows no period; `ChartCard` only tells what was picked, and the page's `ChartChoice` decides what that does. The two stand
  in one wrapper, so a narrow header moves them under the title together.
- `total` (`ChartTotal`, task 106; "Bike distances" alone) puts a label and a number in the middle of the header. Only then is the header a
  grid, laid out by the card's width (a container query, as the sidebar takes a part of the screen); without the input it keeps
  its old classes. From 600 px it has three equal columns (task 108): the title with the subtitle under it, the total, and the
  switch with the select, which wraps under it where a third can't hold both. They have no gap: on an iPad in landscape a third
  is 205 px and the Polish switch 200. Narrower, the total is at the right edge beside the title, and the switch goes last. A `text` of null means none
  now, and its place stays, or the switch would move; an input of null means the chart has none.
- `ChartCard` without a `period` has no switch, and no select: "Bike distance by year" (task 87), which shows the whole history.
- A point's `detail` (`PointTexts`, task 103; the exercises volume's "60 kg × 8 reps × 3 sets", the sessions volume's routine) stands on a line of its own under its row in the
  box, after the point's own date, cut when too wide. With `texts.detailColumn` the table has it whole, in a column between the date and
  the value (`valueColumn` names that one). Six rows with it just fit `isTall` on a phone.
- `formatMarkedDate` names the marked point in the box's heading when it stands for a week or a month, not a date.
- `line-looks.ts` has the six looks: token, class and marker, for the drawing, the legend and the box (both through
  `LineMarker`). Their colours are named after the marker and shared by every chart. A line that needs another keeps its
  marker and takes the colour with `inColour`: one of `lineColours` (orange, red, blue) or another look's (task 109). Never
  add a colour to `lineLooks`: the volume charts take their looks by their place there.
- A new colour must stay apart from every other on its chart in both themes, for colour-blind users too: at least 15 for
  normal vision and 8 for protanopia and deuteranopia (OKLab distance × 100), and 3:1 with the card. `expectLineColours`
  (`e2e/charts.ts`, the sums in `e2e/colours.ts`) checks the measures' and the rides' in the browser; the margins are
  small, so run it after any change of a value.
- A look with a `stroke` (`lineStrokes`: thick, thin, dashed; task 91) has no markers, for a chart with too many points to
  have room for them: the stroke tells the lines apart, and `LineMarker` draws a piece of the line. A single date is a
  dot. Give the line its stroke's `width`.
- A trend (`ChartTrend`, task 93) is an input of its own, not one of the lines: those are in the box, the table and the dates a
  tap finds, and are smoothed. `LinesChart` draws it as a straight series after the lines, cut at the axes' edges
  (`clip`; ECharts then keeps the slope of one that goes below 0 km). `ChartScale.axis` takes its ends' heights, so every axis
  has room for it. The page gives both ends on the chart's scale, and the sentence for screen readers in its own words.
  `trendLook` dashes a line's look; `barTrendLook` is another grey, as the bars' own can't be seen on them. No line of a
  chart is dashed itself, so dashes always mean a trend (form was, until task 102); on an activity's recording, which has no trend, they mean the average (task 136).
  The input takes one or several (`ChartTrends`, task 130: one for each plan of the sessions volume); read it through `trendsOf`. Give
  each of several an `id`, its line's, or ECharts takes one that is gone for the next.
- `filter` (`ChartFilter`, task 130; the sessions volume alone) is a select first in the header, beside the periods. `ChartCard` only
  tells what was picked (`filterPicked`) and closes the box; the page filters its lines. In specs `yearSelect` and `filterSelect` tell the two
  selects apart by their `data-testid`.
- `chart-format.ts` has the pure parts (nearest date, axes, texts).
- The legend is the one place with every name whole, so a long one wraps there; in the box it is cut.
- Specs of a card keep the deferred block a placeholder and put a fake drawing in it (`charts.testing.ts`); only `lines-chart.spec.ts` runs
  ECharts.

## An activity's recording (tasks 124 and 125)

- `RecordingLineChart` draws one value over the seconds since the recording's start. Its own component, as `LinesChart` and `ChartCard` are
  built on dates; what it knows is pixels and pointers. `ActivityRecording` (`features/activities/activity-recording/`) makes the request and
  owns the titles, the readings in the headers, the messages and the screen readers' sentences. It draws one per value, all sharing its mark
  (`markedSeconds`, a `model`), so a mark can stand where a chart has no value. The mark also gives the map its dot (`features/activities/CLAUDE.md`).
- Which values, units, axes, colours and texts: `recordedValues` (`features/activities/recording-values.ts`), pure, from the recording and the
  sport. Another value is one more `ValueShape` there; its `toShown` turns the API's unit into the one on screen, for the points
  and for the average alike.
- The header (tasks 135 and 136): the name with its average (`header`), the reading, the average line's toggle and the arrow, always 44 px
  high, so a mark or a collapse moves nothing. From 680 px of its own width they are on one line; narrower, also on an upright iPad, the
  reading has the second of two rows, whose place is kept; under 480 px the toggle has no text. On one line a collapsed chart keeps the
  toggle's place empty, so the readings stay under one another: that place repeats the switch's width and gap (52 px). `onePlace` in `ActivityRecording` is as high as a header and a drawing: change them together.
- Collapsing (task 135): which charts are open is worked out, not stored: the user's choice (`choices`, gone with the component), else
  all without a map and the first with one. A collapsed chart's drawing isn't on the page (`@if`), as ECharts would measure a width of
  0 in a hidden one; `sideLabels` still has every chart's labels, so expanding one doesn't move the others' lines.
- The average line (task 136): `RecordedValue.average` is the number the header reads, and `averageHeight` what the drawing gets, null for no line;
  the drawing knows nothing of the toggle. It is an ECharts `markLine` of an empty series (`averageSeries`), like the mark, which is drawn over it.
  ECharts leaves out a `markLine` past the axis, so `heightWithin` keeps it on the end. `hiddenAverages` in `ActivityRecording` has
  the charts turned off, gone with the component. The switch gets its 44 px of height from `--rad-line-height`, set on it alone.
- The charts under one another start and end at the same place: each gets every chart's side labels (`sideLabels`), and `alignedGrid` leaves the
  room of the widest. ECharts' own layout (`drawingGrid`) would start each where its own labels end.
- A pace is in seconds per kilometre, so its axis is inverse, and standing still is `Infinity`. `lineWithin` draws what is past the axis's end along
  it, while the moments keep the true values for the header.
- `recording-line.ts` has the pure parts: the line with its gaps (a null row between two stretches), the axes, the nearest moment, how times are
  written.
- ECharts leaves out a value alone between two gaps when a line has no markers, so the line has them and every other point's is `none`.
- The lines are straight, unlike the other charts': there is a point for nearly every pixel.
- Pointers: a mouse hovers; a finger or a pen taps (again within 12 px clears the mark) or slides sideways; up and down scrolls what is around it
  (`touch-pan-y`), and a `pointercancel` puts the mark back as it was. It never listens to `click`. What is drawn lets pointers through, so a
  finger's events stay with the component when a piece of the drawing is replaced under it.
- Moving the mark sends ECharts only the vertical line.
- In e2e the 17 px at the right edge of what scrolls are macOS's scrollbar: a tap there misses the drawing. A mouse left over the dialog marks a
  chart that scrolls under it. WebKit has a mouse at the place of a tap too, which takes the mark away when the viewport is
  resized: mark again after `setViewportSize`.
- A real finger's scroll can't be made in Playwright's WebKit: check it on the iPad after a change of the pointers.
