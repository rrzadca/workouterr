---
task: 92
status: approved
---

# 92. Pick a year on the Progress charts

## Why

The charts on the Progress page go back a year at most. Older training is stored, but only "Bike distance by year" shows it,
as one number a year. The owner wants to pick a calendar year and see that year on the charts (plan, task 92). This softens
the decision of task 76, "what is older than a year is on no chart" (`project-scope.md`, Progress, Volume chart).

## Today

- **The page** has five cards, each with its own request: fitness, fatigue and form; volume; bike distances; bike distance by
  year; walking and running distances. All but the yearly one have a switch, "3 months" and "1 year", and open on 1 year. The
  choice is each card's own and is forgotten on leaving the page.
- **The API**: `GET /api/progress/fitness`, `/volumes`, `/distances/bike` and `/distances/on-foot` require `today` (the
  device's date) and `period`; anything else in `period`, or none, is a 400. `/distances/bike/years` takes only `today`.
  Nothing tells the browser how far back the history goes.
- **The rules** (C# only) work up to today: the volume's change in % starts at the first point given, the distances are weeks
  for 3 months and months for 1 year, and fitness counts every day before the first one shown.
- **When a card disappears**: the distance and fitness cards aren't shown when the answer has no line or no day at all. For a
  period that means "never any"; for a past year it could mean only "none by then".
- **The shared card** (`ChartCard`) is also used by the Measures page, whose charts have the switch too.
- **A demo** has activities from the last 386 days, so in two calendar years, or three if created in the first weeks of a
  year. Its rides are in one or two.

## Behaviour

**The select**

- The fitness, volume, bike distances, and walking and running cards get a select beside the switch, named "Year" ("Rok").
  "Bike distance by year" doesn't, and neither do the charts on the Measures page.
- It lists every calendar year from the one of the user's oldest activity to the current one, oldest first, the same on
  every card. Years without any training in between are listed too. The oldest activity is the earliest finished session or
  stored activity of any sport, by its local start date.
- Its first choice is "Year", which means that none is picked. Each card opens that way, on 1 year.
- Picking a year shows that year, and neither "3 months" nor "1 year" is chosen any more. Picking a period, or "Year" again,
  goes back: to the picked period, or to the one shown before the year.
- Each card has its own choice, forgotten on leaving the page.
- A user without any activity has no select. If the list of years can't be loaded, the charts work as today, without it.

**What a picked year shows**

- Only what started in that year, by local start date: January 1 to December 31 exactly, not from a Monday.
- **The current year** ends today: the distances with the current month, fitness with today.
- **Volume**: the change in % is from each line's first point in that year.
- **Distances**: a point per month, 0 km for a month without the sport. In the year of the first distance ever on that
  chart, the points start with that month, as they do in a period. The legend has the same sports as in every period.
- **Fitness, fatigue and form**: a point per day, with the same numbers that day has in a period, as all the days before count.
  January 1 therefore doesn't start from 0.
- **A year with nothing on that chart**: the card stays, with its legend and select, and says "Nothing in 2024." ("Brak
  wpisów w 2024 roku.").

**The box and the table**

- Picking a year closes the open box, as picking a period does. While the year loads, the old lines stay.
- Dates in another year than the current one are written with it ("Dec 16, 2024", "November 2024"), as today.
- The screen readers' table of the fitness chart has every Sunday and the chart's last day (December 31 for a
  past year). Its caption becomes "Every Sunday of the chart, and its last day" ("Każda niedziela na wykresie i jego ostatni dzień").

**For clients**

- The four endpoints take a `year` in place of the `period`. A request with a period alone gets the answer it gets today.
- A year that isn't a whole number, is below 1 or is after the device's current year is a 400. One before the history isn't: it
  has no points.

### Worked example

Seen on Friday, December 25, 2026. The user's rides and one gravel ride:

| Local start                | Sport  | Metres |
| -------------------------- | ------ | -----: |
| June 14, 2024              | Ride   | 40,000 |
| December 31, 2024, 23:30   | Ride   | 25,050 |
| January 1, 2025            | Ride   | 30,000 |
| March 3, 2025              | Gravel | 12,340 |
| May 2, 2026                | Ride   | 10,000 |

| Year | Points                    | Ride                         | Gravel ride             |
| ---- | ------------------------- | ---------------------------- | ----------------------- |
| 2024 | June to December (7)      | June 40, December 25.1, rest 0 | in the legend, no line |
| 2025 | January to December (12)  | January 30, rest 0           | March 12.3, rest 0      |
| 2026 | January to December (12)  | May 10, rest 0               | in the legend, no line  |

**Volume**: 1,000 kg on December 30, 2024, 1,080 kg on January 2, 2025 and 1,188 kg on November 3, 2025. In 2025 the line
starts at 0.0% with 1,080 kg and ends at +10.0%.

**Fitness**: one load ever, 84 on December 31, 2025. That day has fitness 2 (84 / 42), fatigue 12 (84 / 7) and form -10. 2026
starts on January 1 with fitness 2 (1.95), fatigue 10 (10.29) and form -8.

## Acceptance criteria

**The rules** (hand-computed cases)

- **AC-1** Given a first activity in 2024 and today in 2026, then the years are 2024, 2025 and 2026; given a first activity
  this year, one year; given none, or one only in a later year, none. _(domain case)_
- **AC-2** Given the worked example's rides, then each year has its points: December 31 and January 1 each in their own year,
  the first year from its first month, and the current one to the current month. _(domain case)_
- **AC-3** Given a sport with distances only before or only after the picked year, then it is a line without points; given a
  year before any distance, then every sport is. _(domain case)_
- **AC-4** Given the worked example's volumes, then the change in 2025 is from that year's first point. _(domain case)_
- **AC-5** Given a load on December 31, then January 1 of the next year has the worked example's numbers. Given a past year,
  then its last point is December 31; given the current one, today. _(domain case)_
- **AC-6** Given a year without a load after the first one, then every day is there; given a year before the first load, then
  none is. _(domain case)_

**The API**

- **AC-7** Given only finished sessions, only activities, or both, then the years start with the earlier of the two; a session
  in progress doesn't count, and an activity without a sport type or distance does. Given neither, then no years. _(API test)_
- **AC-8** Given a session or an activity near midnight on New Year's Eve whose UTC date is in the other year, then it counts
  by its local date, in the list and on each of the four charts. _(API test)_
- **AC-9** Given a year on each of the four endpoints, then the answer has that year's values only. _(API test)_
- **AC-10** Given a year that isn't a number, is 0 or negative, or is after the device's current year, then a 400 for that
  field; given a year before the history, a 200 without points. _(API test)_
- **AC-11** Given both a year and a period, or neither, then a 400. _(API test)_
- **AC-12** Given a request with a period alone, as older clients send, then the answer is as before. _(the existing API tests
  with unchanged expectations, and the OpenAPI diff: no answer changes)_
- **AC-13** Given another user's history, then it is in no list and on no chart; without a login, a 401. _(API test)_
- **AC-14** Given a device's date far in the future, then the years end with the current one on Earth. _(API test)_

**The page**

- **AC-15** Given a history from 2024, then the four cards have the select with "Year", 2024, 2025 and 2026, and open on 1
  year; "Bike distance by year" and the Measures charts have none. _(web unit test)_
- **AC-16** Given a picked year, then that card alone asks for it, no period is chosen, and the open box closes. _(web unit
  test)_
- **AC-17** Given a picked year, when a period is picked, then the select is back on "Year" and the period shows; when "Year"
  is picked, then the period from before does. _(web unit test)_
- **AC-18** Given a picked year without points, then the card stays with its legend and select and says so with the year, on
  each of the four cards. _(web unit test)_
- **AC-19** Given a user without years, or a failed request for them, then there is no select and the charts work. _(web unit
  test)_
- **AC-20** Given a past year on the fitness card, then the table has its Sundays and December 31. _(web unit test)_

**Whole flow**

- **AC-21** Given sessions and rides in this year and two years ago, none in between, then a user picks each year, sees its
  values in the box, sees the empty year's message, and goes back to a period: in English and the light theme, and in Polish
  and the dark one, on an iPad-sized and a phone-sized viewport. The header, with its title, switch and select, and the box
  stay inside the card, without sideways scroll. _(end-to-end, on its own imported archive)_
- **AC-22** Given a new demo, then the select has its years and the previous one shows its walks. _(end-to-end)_
- **AC-23** The select opens and is easy to use by touch on the real iPad. _(manual check after the deploy: the list opens as
  an overlay, which only Safari on the device shows for certain)_

## Out of scope

- A select on the Measures page, or going back to "All".
- Comparing two years on one chart; opening a year from its bar on "Bike distance by year".
- Keeping the choice between visits, or one choice for all cards.
- Longer demo data.
- The legal texts and `legalVersion`: nothing new is stored.

## Decisions

From the plan (2026-12-25):

- A select of calendar years on the charts; each chart keeps its own choice; the API works the values out, test-first; a year
  goes by local start date, from January 1 exactly; the Measures charts don't get it.

Found while reading the code (2026-12-25), with no choice left:

- The list of years gets an address of its own, as four cards need it and none of their answers has it.
- The legend must name every sport ever done up to today, whichever year is picked. The rule now drops everything after the
  last day shown, so picking a year before the first ride would remove the card together with its select.
- For the same reason, the fitness card may disappear only when a period has no day, not when a picked year has none.
- The dates in the box and the months already carry their year when it isn't the current one, so they need no change.

From the owner's answers (2026-12-25), each the recommendation:

- Q1: the oldest activity is the earliest finished session or stored activity, one list for all cards. Accepted: a year can be
  empty on some of them. Rejected: a list per card.
- Q2: the select stands beside the switch and one clears the other; "Year" goes back to the period shown before. Rejected: one
  select with the periods and the years (two taps for a period, and the Measures page would differ).
- Q3: oldest first, as on the axis of "Bike distance by year". Rejected: newest first.
- Q4: "Bike distance by year" has no select, against the plan's "every chart": with a year picked it would show exactly the
  "All rides" bars of the card above it. Rejected: its rides by month.
- Q5: a picked year has months on the distance charts, from the month of the first distance ever when that is later than
  January. Rejected: weeks (52 bars are too thin to tap on a phone); 0 km before the first distance (it reads as months
  without training).
- Q6: the volume's change in % starts at each line's first point in the year, as in a period. Rejected: the first point ever.
- Q7: the current year ends today, as the periods do. Rejected: an empty part up to December.
- Q8: the choice isn't kept after leaving the page, like the periods. Rejected: keeping it on the device.
- Q9: a request has either a `period` or a `year`, so `period` becomes optional in the contract; both or neither is a 400.
  Rejected: a required `period` that a `year` overrides.
- Q10: the fitness chart of task 91 gets the select too.

## Open questions

None.

## Scope changes

Applied to `project-scope.md` when built.

- **Progress**, a new entry before the charts, "Picking a year": the select, its years, the oldest activity, how it and the
  periods clear each other, January 1 to December 31 by local date, the current year's end, and an empty year.
- **Progress → Fitness, fatigue and form**: a picked year; the table has every Sunday and the last day.
- **Progress → Volume chart**: the change is since the line's first point in the period or year. The "All" entry: what is older
  than a year shows by picking its year.
- **Progress → Distance charts**: a picked year has months, from the first distance ever when that is later. "Bike distance by
  year" has no select, and why.
- **Accounts → Demo accounts**: the select has two or three years.
- `docs/design/README.md`: the select joins what isn't in the mockups. Feature notes: `api/CLAUDE.md` (Progress, Charts over a
  period), `web/CLAUDE.md` (Progress) and `features/charts/CLAUDE.md`.
