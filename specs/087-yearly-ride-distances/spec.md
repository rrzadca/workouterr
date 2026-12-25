---
task: 87
status: approved
---

# 87. Total bike distance per year

## Why

The bike chart goes back one year at most: since task 76 what is older is on no chart. The archive holds the owner's rides
of many years, and no page says how far they rode in each, or whether this year is ahead of the last. This task adds one
chart with one bar per calendar year.

## Today

- **The page** (`/progress`): three cards, "Volume", "Bike distances" and "Walking and running distances", which load, fail
  and retry apart.
- **"Bike distances"** (`GET /api/progress/distances/bike`): a line for each of six kinds of ride and, behind them, neutral
  bars with all rides together ("All rides"), by week for 3 months or by month for 1 year.
- **The rule** (`DistanceChartRules`): adds exact metres by week or month and rounds once. It has no year.
- **The shared card** (`ChartCard`, `LinesChart`): always has a period switch. Its date axis writes days or months, and it
  leaves room at the ends for bars of a week or a month.
- **The demo**: rides from 349 days ago to yesterday. That is two calendar years for most of the year, but only one for a
  demo created in the second half of December.

## Behaviour

**The chart**

- A new card directly under "Bike distances": "Bike distance by year" ("Dystans rowerowy według lat"), with the line "All
  rides together in each calendar year." ("Wszystkie jazdy razem w każdym roku kalendarzowym.").
- One bar per calendar year, from the year of the first ride ever to the current one. Its height is the distance of all
  the user's rides in that year: the same six kinds as "All rides" on the chart above, in the same neutral colour.
- A ride counts in the year of its local start date. Metres are added exactly, then rounded once to 0.1 km, halves away from
  zero; a distance above 0 is at least 0.1 km.
- A year without a ride after the first one is there with 0 km. That includes the current year, from January 1 until its
  first ride.
- The current year is the last bar, with what is in it so far. A ride dated in a later year waits.
- The chart has no period switch. The axis is in km from 0, and under the bars stand the years; where they don't all fit, as on a phone with
  many years, some are left out.

**The box and the table**

- A tap or a hover marks the nearest year and opens a box, as on the other charts, headed with the year alone ("2026",
  the current one too), with the km of "All rides".
- Screen readers get a table of every year with its km.

**Little or no data**

- A user with rides in one year sees one bar. A user without a ride with a distance doesn't see the card.
- The card loads, fails and retries on its own.

**Around it**

- The three existing charts, and the answers they get from the API, don't change.
- A demo account has the chart, with one or two bars.

### Worked example

Seen on Friday, December 25, 2026:

| Year | Rides, m                                              | Bar      |
| ---- | ----------------------------------------------------- | -------: |
| 2023 | 40,000 (December 31, 23:30) and 25,050                |  65.1 km |
| 2024 | none                                                  |     0 km |
| 2025 | 30,000 (January 1) and 1,200,000                      | 1,230 km |
| 2026 | 58,340 and 5,610; 9,000 on January 1, 2027 is left out |    64 km |

2023 is 65,050 m, a half rounded away from zero. 2026 is 63,950 m, so 64.0: rounding each ride first would give 63.9.

## Acceptance criteria

**The totals** (hand-computed cases)

- **AC-1** Given rides in several years, one on December 31 and one on January 1, then each counts in its own year, and the
  bars are the worked example's. _(domain case)_
- **AC-2** Given a year without a ride between two others, or a current year without one yet, then it is there with 0.
  _(domain case)_
- **AC-3** Given a ride later in the current year than today, then it counts; given one in a later year, it doesn't.
  _(domain case)_
- **AC-4** Given a total halfway between two tenths of a km, then it is rounded away from zero, after adding up; a total
  above 0 that would round to 0 is 0.1. _(domain case)_
- **AC-5** Given no rides, or only rides in later years, then no years. _(domain case)_

**The API**

- **AC-6** Given a ride of each of the six kinds, walks, runs, another sport and an activity without a sport type, then the
  year has the six rides together and nothing else. _(API test)_
- **AC-7** Given a ride near midnight on New Year's Eve whose UTC date is in the other year, then it counts on its local
  date. _(API test)_
- **AC-8** Given a ride without a distance, or with 0, then it adds nothing and doesn't make a year the first one.
  _(API test)_
- **AC-9** Given another user's rides, then they never count; without a login, a 401; without a date, a 400. _(API test)_
- **AC-10** Given a device's date far in the future, then the years end with the current one on Earth. _(API test)_
- **AC-11** The contract is only added to: no existing answer gets a new field or value. _(OpenAPI diff, and the existing
  tests with unchanged expectations)_

**The page**

- **AC-12** Given several years, then the card has its title, a bar for each, the years under them, km from 0, and no period
  switch; the other cards keep theirs. _(web unit test)_
- **AC-13** Given a tap or a hover, then the box has the year and its km, the current year named like any other ("2026"); it
  closes as on the other charts. _(web unit test)_
- **AC-14** Given one year, then one bar; given no years, then no card and no gap. _(web unit test)_
- **AC-15** Given a failed request, then only this card says so, and "Try again" asks only for it. _(web unit test)_
- **AC-16** The table for screen readers has every year, 0 km included. _(web unit test)_

**Whole flow**

- **AC-17** Given a user with rides in several years, then the chart shows their bars and the tapped year's km, with the box
  inside the card and no sideways scroll: in English and the light theme, and in Polish and the dark one, on an iPad-sized
  and a phone-sized viewport. _(end-to-end, on an imported archive: the demo may have only one year)_
- **AC-18** Given a new demo, then it has the chart, with the current year last. _(end-to-end)_
- **AC-19** After the deploy, the owner's years match the yearly totals Strava shows, apart from rides that only one of the
  two has. _(manual check: needs the owner's real data)_

## Out of scope

- Walks and runs per year; a split of a bar by kind of ride; time, elevation or number of rides per year.
- Comparing this year with the same day of last year, or a yearly goal.
- Opening a year's rides from its bar.
- Longer demo data. The demo's rides stay as they are.
- The legal texts and `legalVersion`: nothing new is stored.

## Decisions

- 2026-12-25 (the plan): one bar per calendar year with all rides together, under "Bike distances"; the whole history, so no
  period switch; the same activities, local dates and rounding as the bike chart; the API adds up; no schema change.
- 2026-12-25 (found while reading the code): the API gets an answer of its own for this chart, not a third step on the
  existing one. The browser checks an answer's `step` against a fixed list, so a tab left open would refuse a new value.
- 2026-12-25 (found while reading the code): the end-to-end test of several years imports its own archive. In the second
  half of December a new demo has rides in one calendar year only, so a test counting its bars would fail each December.
- 2026-12-25, Q1: all six kinds of ride count, virtual and e-bike ones too, so "All rides" means the same on both charts.
  Rejected: only rides outdoors without a motor.
- 2026-12-25, Q2: a year without a ride is 0 km, so a break shows as one. Accepted: the new year is an empty place from
  January 1 until its first ride. Rejected: leaving the year out.
- 2026-12-25, Q3: the current year is a bar like the others, and is called just "2026", in the box too. Accepted: nothing on
  the chart says that the year isn't over. Rejected: "2026 so far" in the box; a lighter bar; hiding the year until it ends.
- 2026-12-25, Q4: no km written on the bars: the axis gives the rough value and the box the exact one, at any number of years
  and on any screen.
- 2026-12-25, Q5: a user with rides in one year sees the chart, with one bar. Rejected: only from two years on.

## Open questions

None.

## Scope changes

Applied when built, in `project-scope.md`:

- **Progress → Volume chart**, the "All" entry: what is older than a year is on no chart except the FTP chart and the yearly
  bike distances.
- **Progress → Distance charts**: a new entry for "Bike distance by year": its bars, the zeros, the current year, the rounding,
  the box, no period switch, and when it isn't shown. "Each chart has its own period" then speaks of the other two.
- **Accounts → Demo accounts**: the demo's rides are on this chart too, in one or two years.
