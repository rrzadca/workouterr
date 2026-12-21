---
task: 62
status: approved
---

# 62. Move between weeks

## Why

The start page's week card shows only the current week. Looking back ("did I train three times last week?") means
opening History and counting dates. The scope (Session tracking → the week card, decided 2026-12-19) adds previous /
next buttons, and says every week, the current one included, is read from the API when shown. Today the page reads
every finished session there is, and that answer only grows. The Strava activities in the week (scope: Strava →
Activities in the week, no task yet) will need to be read week by week too, because Strava can't hand over every
activity at once.

This task adds the buttons and a way to read one week from the API. It also settles how a week asks for its range, so
the Strava task can reuse that answer.

## Today

- **Web, start page** (`features/home/home.ts`): reads `GET /api/sessions` (every finished session, unfiltered) and
  passes them to `WeekCard`. The page shows a spinner until the sessions, the active plan, the routines and the session
  in progress have loaded, so the ticks don't appear after the rest. A failed session load shows the week without
  ticks, and the page loads the rest.
- **Web, week card** (`features/home/week-card/`): `currentWeek(sessions, now, language)` builds this device's week,
  Monday first. Each session sits on the local date where it started (`localDay(startedAt, session.timeZone)`). The
  title is always "This week" (`home.week.title`), and the heading names the card's region. `now` is read again on
  `visibilitychange`, so an iPad left open overnight moves to the new day when it is shown again.
- **API** (`SessionHistoryEndpoint.ListSessions`, `GET /api/sessions`): every finished session of the user, latest
  first, as `SessionSummaryResponse`. It has no query parameters. Its comment and `Sessions/CLAUDE.md` already say
  that paging would come as optional query parameters. History (`features/history/history.ts`) reads the same
  endpoint and needs all of it.
- **API**: a session stores its start in UTC and the device's IANA time zone, which is validated on save
  (`SessionRequest`), so the database knows every session's local date. The deprecated preload's `recentSessions`
  read "the last 9 days" instead: the week plus a day on each side for time zones, cut on the device.
- **Scope**: Strava's range is described as "by default the last 9 days, like the week's sessions; an earlier week
  when the card moves back". That line predates this task.
- **End-to-end**: `history.spec.ts` finds the card as the region named "This week".

## Behaviour

- The week card's title row holds the title, then on the right a "This week" button (only when another week is
  shown), and previous / next buttons with icons only (labelled "Previous week" / "Next week" for screen readers).
- On the current week the title reads "This week". On any other week it reads the week's range, Monday to Sunday, in
  the app's language: "Dec 15 – 21" / "15–21 gru". A week across two months reads "Nov 30 – Dec 6" / "30 lis–6 gru".
  A week outside the current year adds the year: "Dec 29, 2025 – Jan 4, 2026" / "29 gru 2025–4 sty 2026".
- Previous moves one week back, with no limit. Next moves one week forward and is disabled on the current week. "This
  week" returns to the current week at once.
- A moved-to week shows its days and dates at once. Its ticks and session entries appear when its sessions arrive,
  and the card is marked busy meanwhile. The buttons stay usable while a week loads. Pressing again drops the
  older load, so the card never shows a week's sessions under another week's dates.
- A week whose sessions fail to load shows its days without ticks or entries, with no error message (scope). Moving
  away and back reads it again.
- The start page always opens on the current week. The shown week is not kept in the address, on the device or
  between visits.
- The first load of the page waits for the current week's sessions, as today, so the ticks never pop in after the
  rest. Only later moves load inside the card.
- When the date changes with the page open (seen when the page is shown again, or when a button is pressed):
  - on the current week, the card follows today into the new week, and reads that week;
  - on an earlier week, the card stays on that week. Its title, the next button and the "This week" button follow the
    new today: the week that was current gets its range title, and next becomes enabled.
- The API answers the finished sessions of a range of local dates. A session is in the range when the date where it
  started, in its own time zone, is in the range: the same rule the card uses to put it under a day. Without a
  range, the endpoint answers every finished session as today, so History and older clients are unchanged.
- Screen readers hear the new title when the week changes (the title is a polite live region). The card's region
  takes its name from the title.

## Acceptance criteria

- **AC-1** Given sessions started on several local dates, in different time zones, when a client asks
  `GET /api/sessions?from=2026-12-14&to=2026-12-20`, then the answer holds exactly the finished sessions whose start's
  local date in their own time zone falls from the 14th to the 20th, inclusive. A session at 23:30 on the 20th in
  `Europe/Warsaw` (22:30 UTC) is in, and one at 00:30 on the 21st in `Europe/Warsaw` (23:30 UTC on the 20th) is out.
  It holds no session in progress and none of another user. _(API test)_
- **AC-2** Given only `from`, or only `to`, the range is open on the other side. Given neither, the answer is every
  finished session, as today. _(API test)_
- **AC-3** Given `from` later than `to`, or a value that isn't an ISO date, then the API answers 400 Problem Details.
  _(API test)_
- **AC-4** The OpenAPI document and the generated client gain two optional query parameters on `ListSessions`, and
  nothing is removed or renamed. _(contract checks: `check-openapi.sh`, `check-api-client.sh`)_
- **AC-5** Given the start page, when it opens, then it asks for the current week's Monday to Sunday (this device's
  dates), the title reads "This week", next is disabled and no "This week" button shows. _(web unit test)_
- **AC-6** Given the current week, when previous is pressed twice, then the card asks for the week two back, shows
  its range title and its sessions under their days, next is enabled and "This week" shows. Next then moves one week
  forward. "This week" returns to the current week and disables next. _(web unit test)_
- **AC-7** Given a week whose load fails, then the card shows that week's days and title with no ticks or entries and
  no error, and the rest of the page still shows. _(web unit test)_
- **AC-8** Given a move to another week, then while its sessions load the card shows the new week's dates with no
  ticks and is marked busy (`aria-busy`). A slower answer for a week already left never shows. _(web unit test)_
- **AC-9** The title reads the week's range in English and Polish: within a month, across two months, and across two
  years (with the year). A week of an earlier year within one month carries the year too. _(web unit test on the
  title function)_
- **AC-10** Given the current week shown, when the date changes into the next week and the page becomes visible
  again, then the card shows and reads the new current week. Given an earlier week shown, then it stays on that week,
  and the title, next and "This week" follow the new today. _(web unit test with a mocked clock)_
- **AC-11** On an iPad-sized viewport, a user with a session last week goes back one week, sees that session under
  its day, and returns with "This week". _(end-to-end, both iPad projects)_
- **AC-12** History still lists every finished session. _(existing API and end-to-end tests stay green)_
- **AC-13** Every check `deploy.sh` runs passes. _(the checks)_

## Out of scope

- **Strava activities in the week**: no task yet. This task only records the range they will ask for (decision Q2).
- **Swipe** between weeks (scope: buttons only), and a date picker to jump to a far week.
- **Re-reading the shown week** when the page becomes visible again on the same week (a session finished on another
  device meanwhile). The page reads everything again on its next visit, as today.
- **Paging History**: it keeps reading everything. The new parameters would let it page later.
- **Caching weeks** already seen during one visit: each move reads its week again (a small answer). The first load's
  wait covers the common case.

## Decisions

- 2026-12-19 (scope): buttons only, no swipe; "This week" title and button; next disabled on the current week,
  previous without limit; opens on the current week; every week read from the API when shown; a failed load shows the
  week without entries.
- 2026-12-21: the shown week lives in the card's state only, not in the address or on the device, so "always opens
  on the current week" holds after a reload, a link or a return from another page.
- 2026-12-21, Q1: a week asks `GET /api/sessions` with optional `from` / `to` local dates (ISO, inclusive). The API
  matches each session's start's local date in its own time zone (every stored zone is a validated IANA name, so the
  database can work it out). Without them the answer is every finished session, as today. The range means what the
  card means, and the rule lives in one place per side. The plan decides how the SQL does it. Rejected: UTC instants
  that each client widens and cuts again (the old 9-day window), and no API change (against the scope, and the answer
  keeps growing).
- 2026-12-21, Q2: the Strava activities in the week will ask for the same `from` / `to` local dates. That endpoint
  widens them by 14 hours on each side for Strava's `after` / `before` timestamps, then cuts by each activity's local
  start date. Recorded in the scope only; nothing is built now. Rejected: leaving it to the Strava task (two ways of
  naming a week).
- 2026-12-21, Q3: while another week loads, the card shows its title and dates at once, with no ticks, marked
  `aria-busy`; ticks and entries fill in when they arrive. Rejected: the old week dimmed until the new one arrives (for
  a moment the dates don't match the tap), and a spinner in place of the days (the card collapses on every tap).
- 2026-12-21, Q4: the range is written with `Intl.DateTimeFormat.formatRange`, day and short month, in the app's
  language, with the year when the week isn't wholly in the current year ("Dec 15 – 21", "15–21 gru"). It matches
  every other date in the app, which all go through `Intl` with the app's language. Rejected: day-first English via
  `en-GB` (the card's dates would differ from History's), and hand-written formats in Transloco.
- 2026-12-21, Q5: when the date changes with the page open, a card on the current week follows it to the new week;
  a card on an earlier week stays there, and its title, next and "This week" follow the new today. The date is read
  again when the page is shown again and on every button press; no timer at midnight. Rejected: the week as an offset
  from today (the content shifts under the user), and returning to the current week on every date change.
- 2026-12-21, Q6: the buttons all sit on the right of the title: "This week" (on another week only), then previous /
  next as icon-only `rad-button`s, at least 44 px. The title keeps the left edge, as on every card, and truncates on a
  phone before the buttons wrap. Rejected: previous and next on either side of the title (it moves as its length
  changes, and "This week" has no natural place).

## Open questions

None.

## Scope changes

- Session tracking → the week card, the line "Every week, the current one included, is read from the API when
  shown…" gains: "by its Monday-to-Sunday local dates; the API answers the sessions whose start's local date, in their
  own time zone, falls in them (task 62, 2026-12-21). While another week loads, the card shows its dates at once and
  its ticks when they arrive. When the date changes with the page open, a card on the current week follows it to the
  new week, and a card on an earlier week stays there."
- Session tracking → the week card, the title line gains the format: "the range in the app's language, with the year
  when the week isn't wholly in the current year (e.g. "Nov 30 – Dec 6", "30 lis–6 gru")".
- Strava → Activities in the week → Read live: "the asked range (by default the last 9 days, like the week's
  sessions; an earlier week when the card moves back)" becomes "the shown week's local dates, like the week's
  sessions; the API widens them for Strava's timestamps and cuts by each activity's local start date (task 62,
  2026-12-21)".
