---
task: 110
status: approved
---

# 110. Previous and next year on the "This year" card

## Why

The start page's "This year" card (task 99) sums up only the current year. How last year went, and how this one compares with it,
can't be read anywhere in these numbers. The week card above it already moves between weeks (task 62), so the year card gets the
same buttons (the plan, task 110).

## Today

- **The card** (`features/home/year-card/`) stands last on the start page, with the fixed title "This year" and four parts: bike rides,
  hikes, walks and weight training. It loads, fails and tries again on its own. While it loads, a spinner stands in place of all four
  parts, and the card is much lower than with its numbers.
- **The date** comes from the week card's `WeekNavigation`, read again when the page is shown again and on every press of the week's
  buttons. A new date is a new request, which drops the old numbers, so an old year's never stand under a new one.
- **The API**, `GET /api/progress/year-summary?today=`, sums up the year of `today`, the device's date. A date further ahead than any
  place on Earth has reached is silently held to that latest date. Nothing else chooses the year, and the answer doesn't name it.
- **The Progress charts** already take a `year` (task 92): whole digits, from 1 to the current year, else a 400 whose errors name `year`.
- **The week card's header** is the model: the title on the left, a polite live region that also names the card; on the right "This week"
  (on another week only), then two icon buttons, "Previous week" and "Next week".

## Behaviour

**Moving**

- The card's title row has the title on the left and, on the right, a "This year" button (only when another year is shown), then
  previous and next as icon buttons, named "Previous year" and "Next year" ("Poprzedni rok", "Następny rok") for screen readers.
- The title is "This year" ("Ten rok") on the current year, and the year alone, "2025", on another.
- Previous goes one year back, with no limit. Next goes one year forward and is disabled on the current year. "This year" returns at once.
- The start page always opens on the current year. The year shown isn't kept in the address, on the device or between visits.
- The week card and the year card move on their own: a press on one never changes what the other shows, unless the date has changed.

**The numbers**

- An earlier year shows the same four parts, counted and rounded by the same rules, with 0 for what it lacks.
- Its distance of rides is that year's bar on "Bike distance by year" (Progress), as it already is for the current year.

**Loading and failing**

- A press changes the title at once and drops the old numbers. The parts keep their names and icons, and one spinner stands where the
  numbers were, on the first load too (Q3). The buttons stay usable while a year loads. Pressing again drops the
  request for the year left, so a year's numbers never stand under another's title.
- The card keeps its height while a year loads or when it can't be loaded, so the buttons don't move under the finger (Q3).
- A year that can't be loaded says "Couldn't load the year's numbers." in the room of the parts (Q4), with "Try again", which asks for that year. The buttons still work, and moving to another year asks
  for that one.

**The date changes with the page open** (as on the week card, read when the page is shown again and on every press of either card's buttons)

- On the current year, the card follows into the new one, and asks for it.
- On an earlier year, it stays there. The year that was current is now an earlier one: next leads to it first, then to the new one.
- A first press of previous after midnight on New Year's Eve therefore shows the year just ended, now under its number.

**Screen readers** hear the new title when the year changes. The card's region takes its name from the title.

**For clients**: one optional parameter is added to the endpoint. A request without it gets the same answer as today (Q1, Q2).

### Worked example

On December 27, 2026, for a user whose oldest training is from 2025:

| Pressed   | Title     | "This year" button | Next     | Shows                       |
| --------- | --------- | ------------------ | -------- | --------------------------- |
| (opened)  | This year | no                 | disabled | 2026                        |
| previous  | 2025      | yes                | enabled  | 2025                        |
| previous  | 2024      | yes                | enabled  | 2024: 0 in every part       |
| next      | 2025      | yes                | enabled  | 2025                        |
| This year | This year | no                 | disabled | 2026                        |

## Acceptance criteria

**The API**

- **AC-1** Given activities of every counted kind and finished sessions in 2025 and in 2026, when 2025 is asked for with a `today` in 2026, then
  the answer has only 2025's numbers, and its distance of rides equals 2025's bar of `GET /api/progress/distances/bike/years`. _(API test)_
- **AC-2** Given an activity and a session near midnight on New Year's Eve, whose UTC date is in the other year, when the earlier year is asked
  for, then each counts only in the year of its local date. _(API test)_
- **AC-3** Given a year without anything, before the user's first training or as far back as year 1, then every number is 0. _(API test)_
- **AC-4** Given a request without a year, then the answer is that of `today`'s year, as before; asking for that year by its number gives the same
  answer. _(API test; the endpoint's present tests pass unchanged)_
- **AC-5** Given a year after `today`'s, or a value that isn't a year (`0`, `-1`, `abc`, empty), then a 400 Problem Details whose errors name
  `year`. The same goes for a year after the current one when `today` is far ahead too. _(API test)_
- **AC-6** The contract gains one optional query parameter; nothing is removed, renamed or newly required. _(OpenAPI diff, `check-openapi.sh`,
  `check-api-client.sh`)_

**The card**

- **AC-7** Given the start page, when it opens, then the title is "This year", next is disabled, there is no "This year" button, and the request
  is today's, without a year. _(web unit test)_
- **AC-8** Given the worked example's presses, then each step has its title, its buttons and its request, in English and in Polish.
  _(web unit test)_
- **AC-9** Given a move, then until the answer comes the new title stands over the four parts' names and a spinner, without any number,
  the card is marked busy and the buttons work. The first load looks the same. _(web unit test)_
- **AC-10** Given previous pressed twice quickly, then the first year's request is cancelled, and only the second year's numbers show.
  _(web unit test)_
- **AC-11** Given an earlier year that can't be loaded, then the card says "Couldn't load the year's numbers." under that year's title. "Try again" asks for the same year; previous,
  next and "This year" ask for theirs, and the message goes. _(web unit test)_
- **AC-12** Given the current year shown, when the page is shown again on January 1, then the card asks for the new year. Given an earlier one,
  then it stays, with next leading to the year just ended. Given previous pressed on January 1 on a page not hidden since, then it shows the year
  just ended under its number. _(web unit tests with a mocked clock)_
- **AC-13** Given the title, then it is a polite live region and names the card's region; the icon buttons are named for the year, unlike the
  week's. _(web unit test)_
- **AC-14** Given a press on one card, then the other keeps its title and sends no request. _(web unit test)_

**Whole flow**

- **AC-15** Given a new demo, when previous is pressed, then the card has the last year's number as its title and the numbers that the demo's own
  activities and sessions of that year add up to; "This year" returns to the current ones. In English and the light theme, and in Polish and the
  dark one, on an iPad-sized and a phone-sized viewport, with the header on one line and no sideways scroll. _(end-to-end)_
- **AC-16** Given the page scrolled to its end, when a year is loading, or can't be loaded, then the previous button is where it was when pressed, on both
  viewports. _(end-to-end, as unit tests have no layout; the answer is held back, then refused)_
- **AC-17** After the deploy, the owner's rides of an earlier year equal its bar on the Progress page. _(manual check: needs the owner's real data)_

## Out of scope

- Both years side by side, or a difference in percent.
- A select of years, as on the Progress charts, and a swipe: buttons only, as on the week card.
- Opening the activities behind a number.
- Keeping years already seen: each move asks again, as the week does.
- More demo data. The demo goes back about a year, so depending on the day last year is nearly full or nearly empty.
- The week card, which stays as it is.

## Decisions

From the plan (2026-12-27):

- Previous and next buttons beside the title, buttons only; "This year" or the year alone as the title; a "This year" button to return; next
  disabled on the current year, previous without a limit; opens on the current year; the same four parts and rules, with 0 for what is missing.
- When the date changes, a card on the current year follows it and one on an earlier year stays.

Found while reading the code (2026-12-27), with no choice left:

- On the current year the card sends no `year`, only `today`, as now. A device whose clock is a year ahead then still gets an answer, since the API
  holds `today` to a possible date, while its year sent by number would be refused.
- The two cards share one date, so a press on either reads it again for both, or they could disagree about today.
- The year is written as plain digits, never through the number format, which would give "2,025".

From the owner's answers (2026-12-27), all as recommended:

- Q1: an earlier year is asked for with an optional `year` beside `today`, which keeps its meaning, the device's date. The Progress charts read
  the same way. Rejected: the year's December 31 as `today` (the parameter would lie about the date, and no wrong year could be refused); an
  address of its own (a second endpoint for the same answer).
- Q2: the API accepts the years from 1 to the current one, else a 400 that names `year`, the charts' rule. Rejected: zeros for a later
  year (they hide a client's mistake); only from the oldest training (previous has no limit).
- Q3: while a year loads, the parts keep their names and icons and one spinner stands where the numbers were; a failed year's message takes the
  same room. The card is last on the page, so a lower one would scroll the buttons away from the finger. Accepted: on a phone a long walking
  time can take two lines in one year and one in another, so the height can still change by a line when the numbers arrive. Rejected:
  a spinner in place of the names too (they would blink on every press); the old numbers dimmed (under another year's title).
- Q4: one message for every year, "Couldn't load the year's numbers."; the title says which. The Polish text stays. Rejected: the year in the
  message.

## Open questions

None.

## Scope changes

To apply to `project-scope.md` when built:

- **Session tracking → the "This year" card**, a new entry: "Previous / next buttons beside the title move between years, like the week's (task 110,
  2026-12-27; buttons only). The title is "This year" for the current year and the year itself ("2025") for another, from which a "This year"
  button returns. Next is disabled on the current year; previous has no limit. The start page always opens on the current year. An earlier year has
  the same four parts by the same rules, with 0 for what it lacks. While a year loads its title is there at once, the parts keep their names and a
  spinner stands for the numbers; the card keeps its height, also when the year can't be loaded".
- **The same card**, its first line: it sums up "a calendar year, the current one when the page opens".
- **The same card**, "in the year of the device's date" becomes "in the year shown; the current one is that of the device's date".
- **The same card**, "Try again" asks for the year shown.
- **The same card**, the change of date: "a card on the current year follows it to the new one, and a card on an earlier year stays there".
- **Progress → Distance charts**, "Bike distance by year": every year's bar, not only the current one's, is the distance of rides on the card for
  that year.
