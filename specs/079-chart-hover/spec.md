---
task: 79
status: approved
---

# 79. Chart details on hover

## Why

On every chart, the box with a date's values opens only after a click. With a mouse or a trackpad the owner wants it on
hover (2026-12-23). A finger can't hover, so on the iPad a tap stays as it is: this adds a way to open the box.

## Today

- **The charts**: "Volume" and the two distance charts (Progress), "Changes over time" and "FTP" (Measures). All five are
  the shared `ChartCard`, with the drawing in `LinesChart`.
- **A click or a tap**, anywhere on the drawing, marks the nearest date that has a point: a vertical line, and a box
  beside it. The app doesn't tell a mouse from a finger.
- **The box closes** on a second click on the same date, for another period, and when its date loses its point. Moving the
  mouse away leaves it open.
- **While another period's points load**, a click does nothing.
- **The box lets the pointer through** to the drawing under it.
- **The end-to-end "taps"** are Playwright's mouse clicks: no test touches a chart as a finger does.

## Behaviour

**With a mouse or a trackpad**

- Over the drawing, the line and the box are at the date with a point nearest to the pointer. They move when the nearest
  date changes, and stay still while it doesn't.
- When the pointer leaves the drawing, both go.
- The box coming under the pointer changes nothing: it doesn't flicker, and the date under it can still be reached.
- A click does nothing (Q1).
- While another period's points load, no box opens. Once they are there, the next move opens it.

**With a finger**

- As today: a tap opens the box, a tap on another date moves it, a tap on the same date closes it. Lifting the finger
  doesn't close it.
- An Apple Pencil taps like a finger, and hovering with it does nothing (Q2).

**Both on one device** (an iPad with a trackpad, a laptop with a touch screen)

- What is used at that moment decides, not the device.
- There is only ever one box. A mouse moving over the drawing takes over the one a tap left open, and closes it on leaving
  (Q3).

The box's look, its texts, the legend and the screen readers' table don't change.

## Acceptance criteria

- **AC-1** Given a mouse over the drawing, when it moves from one date to another, then each nearest date is marked in
  turn. _(web unit test)_
- **AC-2** Given a mouse moving while the nearest date stays the same, then the chart isn't drawn again. _(web unit test)_
- **AC-3** Given a box opened by hovering, when the mouse leaves the drawing, then the line and the box go. _(web unit
  test)_
- **AC-4** Given a mouse over the drawing, when it clicks, once or twice, then the box stays as it was. _(web unit test)_
- **AC-5** Given a finger, then a tap opens the box, lifting the finger leaves it open, and a second tap on the date closes
  it, also when the browser calls the tap's click a mouse's (Decisions). _(web unit test)_
- **AC-6** Given a pen, then moving it over the drawing and away does nothing, and its tap works as a finger's. _(web unit
  test)_
- **AC-7** Given a box a tap left open, when a mouse moves over another date, then the box moves there, and goes when the
  mouse leaves. _(web unit test)_
- **AC-8** Given another period's points still loading, when a mouse moves over the drawing, then no box opens; once they
  are there, the next move opens one, on the same date too. _(web unit test)_
- **AC-9** Given the Measures and Progress pages, when a mouse goes from the first date to the last and leaves, then the box
  follows, whole inside its card, stays when it is itself under the pointer, and closes. _(end-to-end)_
- **AC-10** Given the same pages, when a finger taps, then the box opens, moves and closes as before the task. _(end-to-end,
  with real touches in place of today's clicks)_
- **AC-11** On the owner's iPad, a finger's tap opens the box, it stays open, and a second tap closes it. _(manual check:
  Playwright imitates touch, and its WebKit isn't Safari on an iPad)_

## Out of scope

- Opening the box with the keyboard: screen readers have the table of every point.
- Dragging a finger along the chart to move the box.
- Marking the same date on every chart of a page at once.

## Decisions

- 2026-12-23 (the owner): the box opens on hover with a mouse or a trackpad; a tap stays.
- 2026-12-23 (the plan task): the event tells a mouse from a finger, not the device, as an iPad can have a trackpad.
- 2026-12-23, from a check of both engines: the type is taken from the **press** (`pointerdown`), never from the `click`.
  After a tap, Playwright's WebKit 27.2 reports `touch` on every pointer event but `mouse` on the click; Chromium 160 says
  `touch` on both. Trusting the click would make taps do nothing wherever the browser does that. Not checked on a real
  iPad, hence AC-11.
- 2026-12-23, Q1: a mouse click does nothing, as hovering already shows the date. Accepted: a mouse can't keep a box open
  once it leaves. Rejected: opening and closing as today (the click would close what the hover opened); pinning the box (a
  second state that nothing asks for yet).
- 2026-12-23, Q2: an Apple Pencil taps like a finger, and its hover does nothing. Rejected: hovering with it, as only some
  iPads and Pencils can.
- 2026-12-23, Q3: a hover takes over a box a tap left open, and closes it on leaving, so there is only ever one. Rejected:
  keeping the tapped box until a tap closes it; bringing it back when the mouse leaves.

## Open questions

None.

## Scope changes

Applied when built, in `project-scope.md`:

- **Body measures → Changes over time**: beside the tap, that a mouse or a trackpad opens the box by hovering, that it
  follows to the nearest date and closes on leaving, that a mouse click does nothing, that a Pencil counts as a finger, and
  that a hover takes over a tapped box. "No box until a tap" becomes "until a tap or a hover".
- **Progress → Volume chart, Distance charts** and **Body measures → FTP chart**: "a tap" becomes "a tap or a hover", as on
  "Changes over time".

Feature notes: `web/projects/workouterr/src/app/features/charts/CLAUDE.md`. The design notes don't change.

## Plan

A small task: the web app only, with no change to the API or the database.

**Approach.** `LinesChart` turns pointers into dates, as it alone knows where a date is in pixels; `ChartCard` keeps the one
marked date, whoever set it. So the five charts get it at once, and no page changes.

**Changes**, in `features/charts/` unless named:

- `LinesChart`: a new output, `dateHovered`, with the nearest date on a mouse's `pointermove` and null on its
  `pointerleave`; other pointers' are ignored. `pointerdown` notes the type of the press, and the click that follows is
  dropped for a mouse. A click without a press counts as a tap. Finding the date moves to a method both ways share.
- `ChartCard`: `hoverDate` sets the marked date, and only null while points load. A signal set to the value it has tells
  nobody, so the same date again draws nothing (AC-2), and no "last hovered date" is kept that could go stale (AC-8).
- `charts.testing.ts`: the fake drawing gets the new output.
- `e2e/charts.ts`: `tapChart` touches (`tap`) instead of clicking, so every test that uses it does; `hoverChart` and
  `leaveChart` are new.

**Tests**, each written first and seen failing: AC-1 to 7 in `lines-chart.spec.ts`, for the events, and in a new
`chart-card.spec.ts`, for the marked date, with AC-8. AC-9 in `measures.spec.ts` and `progress.spec.ts`. AC-10 is the
existing steps there and in `demo.spec.ts`, now by touch: they pass before the change too, and guard it. AC-5's mislabelled
click is sent by hand in the unit test, so it stays covered if WebKit changes.

**Order of work**, each step ending green: 1. `tapChart` by touch (AC-10); 2. the drawing's events (AC-1, 4 to 6); 3. the
card (AC-2, 3, 7, 8); 4. hovering end to end (AC-9); 5. the scope and the notes, then `npm run lint`, `npm run build`,
`npm test -- --watch=false` and `npm run e2e`.

**Deploy and risks**: no migration, contract or configuration, any day.

- A date change hands the whole chart to ECharts again, and hovering makes many more of them than tapping. The volume
  chart is the largest: a year of training days for up to six exercises. Checked by eye on the demo's; if it lags, only
  the marked line is sent.
- Hovering during the opening animation (0.5 s) may cut it short, as a tap could already. Also checked by eye.
- The session screen isn't touched, so `/ipad-check` isn't due; AC-11 is a check of its own after the deploy.
