---
task: 75
status: approved
---

# 75. Distance charts of rides and of walks and runs

## Why

The app stores every ride, walk and run (the Strava archive, Garmin) but shows them one at a time: in the week card and
in the history. How far the user rides in a week, and whether that grows, shows nowhere. This task adds two charts of
distances to the Progress page, on the drawing task 74 made for any page.

## Today

- **The page** (`/progress`): two cards, "Volume" and "Personal records", which load, fail and retry apart.
- **The shared chart** (`features/charts/`): the card with the period's switch, the legend, the box at the tapped date and
  the table for screen readers. It knows one kind of value, a change in %: the axis, the box and the table all write it.
  The box's heading is always one date.
- **The activities**: each has a sport type (Strava's key, `Ride`; none for a name or a Garmin type the app doesn't know),
  a stored local start and a distance in metres, exact, or none, or 0. `GET /api/activities` lists them; nothing adds them
  up.
- **Garmin's types** arrive as the app's: a road or an indoor ride is a `Ride`, a treadmill run a `Run`, rucking and
  mountaineering a `Hike`.
- **The owner's archive** (checked at task 63, 2026-12-21; 1,159 activities): Jazda, Jazda wirtualna, Jazda na rowerze
  elektrycznym, Spacer, Wędrówka, Bieganie, Pływanie, Trening, Trening siłowy. No gravel, MTB or e-MTB ride, so there is
  no Polish name to add to `strava-sport-types.json`. It does have e-bike rides.
- **Demo accounts**: twelve activities over four weeks: six rides, four runs, two walks.

## Behaviour

**The charts**

- The Progress page has two more cards between "Volume" and "Personal records": "Bike distances" ("Dystanse rowerowe") and
  "Walking and running distances" ("Dystanse spacerów i biegów").
- A point is the total distance of one sport in one week, Monday to Sunday, for 3 months, and in one calendar month for 1
  year and All. An activity counts on its stored local start date.
- A week or month without the sport is a point at 0 km. The points start with the period, or with the first distance
  ever on that chart when it is later, so the time before the user had any data isn't a row of zeros.
- The current week or month is the last point, with what is in it so far. An activity dated after it waits.
- 3 months starts on the same Monday as the volume chart. 1 year starts on the 1st of the month that holds the same day a
  year ago, so its first month is whole.
- The axis shows km from 0. There is no change in %, on the drawing, in the box or in the table.
- Each card has its own period switch, which opens on 3 months.

**The lines**

| Chart               | Line                 | In Polish                     | Sport types                     | Look     |
| ------------------- | -------------------- | ----------------------------- | ------------------------------- | -------- |
| Bike                | Ride                 | Jazda                         | `Ride`                          | circle   |
| Bike                | Gravel Ride          | Jazda gravelowa               | `GravelRide`                    | square   |
| Bike                | Mountain Bike Ride   | Jazda na rowerze górskim      | `MountainBikeRide`              | triangle |
| Bike                | E-Mountain Bike Ride | Jazda na e-MTB                | `EMountainBikeRide`             | diamond  |
| Bike                | Virtual Ride         | Jazda wirtualna               | `VirtualRide`                   | pin      |
| Bike                | E-Bike Ride          | Jazda na rowerze elektrycznym | `EBikeRide`                     | star     |
| Walking and running | Walk                 | Spacer                        | `Walk`                          | circle   |
| Walking and running | Hike                 | Wędrówka                      | `Hike`                          | square   |
| Walking and running | Run                  | Bieganie                      | `Run`, `TrailRun`, `VirtualRun` | triangle |

- A sport always has the same look, whichever others are shown. The colours are the six the app has.
- The names are the ones the history uses for the sport, in the app's language.
- The legend has every sport the user has ever had a distance in, and no other. It stays the same from one period to
  another. One without a distance in the period has its name there but no line, and no row in the box.

**The box and the table**

- A tap marks the nearest week or month. The box is headed with it: "This week", "Dec 14 – 20", "This month" or "November
  2026", and has a row for each drawn line with its distance, "64 km", 0 included.
- Distances are written as in the history: km with at most one decimal, and never 0 for a distance above 0. The total is
  added up exactly, then rounded, halves away from zero.
- Screen readers get a table of every point: the sport, the week or month, the distance.

**Little or no data**

- A chart whose sports the user has never had a distance in isn't shown; without any, neither is.
- Nothing in the period: the card says so, with the switch and the legend. One point is a marker.
- Each card loads, fails and retries on its own; the others still show.

**Around it**

- A new import, a Garmin sync or deleted activities show when the page is next opened.
- "Volume" and the Measures page look and work as before.

### Worked example

Rides, seen on Wednesday, December 23, 2026:

| Week        | Rides, m                         | Point   |
| ----------- | -------------------------------- | ------: |
| Nov 30      | 42,600 and 35,800 (Sunday 23:30) | 78.4 km |
| Dec 7       | none                             |    0 km |
| Dec 14      | 58,340 and 5,610                 |   64 km |
| Dec 21      | 5,600                            |  5.6 km |

The week of Dec 14 is 63,950 m, so 64.0: rounding each ride first would give 63.9. The Sunday ride started on Monday in
UTC for a user west of Greenwich, and still belongs to the week it was ridden in.

## Acceptance criteria

**The totals** (hand-computed cases)

- **AC-1** Given several weeks, two rides in one and none in another, then each week has its total, 0 for the empty one:
  the worked example. _(domain case)_
- **AC-2** Given a total halfway between two tenths of a km, then it is rounded away from zero, after adding up; a total
  above 0 that would round to 0 is 0.1. _(domain case)_
- **AC-3** Given a week over New Year, then it is one point; given months, December and January are two, and a month without
  the sport between them is 0. _(domain case)_
- **AC-4** Given a first distance later than the period's start, then every line of the chart starts at that week or
  month; given an earlier one, at the period's start. _(domain case)_
- **AC-5** Given no distance, then no points. _(domain case)_

**The API**

- **AC-6** Given activities of every sport in the table, then each is on its own line and chart, trail and virtual runs in
  the run; any other sport, and one with no type, is on none. _(API test)_
- **AC-7** Given an activity without a distance, or with 0, then it adds nothing, and doesn't make a line exist. _(API
  test)_
- **AC-8** Given a sport with a distance only before the period, then the answer names it without points; one never done
  isn't there. _(API test)_
- **AC-9** Given an activity near midnight whose UTC date is another week or month, then it counts on its local date. _(API
  test)_
- **AC-10** Given activities from the Strava archive and from Garmin, then both are in one total. _(API test)_
- **AC-11** Given 3 months, then weeks, an activity on the first Monday in and one on the Sunday before out; given 1 year,
  months, the 1st in and the day before out; given All, months from the first one. The current week or month is the last,
  and an activity after it is left out. _(API test)_
- **AC-12** Given an unknown period or no date, then a 400; no login, a 401; another user's activities never count. The
  contract is only added to. _(API test, OpenAPI check)_

**The page**

- **AC-13** Given several sports, then each card has its title and a legend with each name, colour and marker, a sport
  without a distance in the period included. _(web unit test)_
- **AC-14** Given a tap, then the box has the week or month and every drawn line's km, and no change; it closes as on
  "Volume". _(web unit test)_
- **AC-15** Given the axis, then it is in km, starts at 0 and ends on a whole step above the longest total. _(web unit
  test)_
- **AC-16** Given one line, one point, or nothing in the period, then the card shows what Behaviour says for each; given no
  sport of a chart, its card isn't there. _(web unit test)_
- **AC-17** Given one card that fails, then the others still show, and "Try again" asks only for that one; another period on
  one card leaves the others as they are. _(web unit test)_
- **AC-18** The table for screen readers has every point, without a column for a change. _(web unit test)_
- **AC-19** The Measures and "Volume" tests pass with unchanged expectations; one file still imports ECharts, and the first
  load stays within its budget. _(web unit and end-to-end tests, the build)_

**Whole flow**

- **AC-20** Given a new demo, then its rides are on one chart and its walks and runs on the other, with the km of the
  tapped week: in English and the light theme, and in Polish and the dark one, on an iPad-sized and a phone-sized viewport,
  with the whole box inside the card. _(end-to-end)_
- **AC-21** Six lines, zeros included, can be told apart in both themes. _(manual check: judged by eye)_

## Out of scope

- Moving time, elevation or the number of activities; any other sport (swimming is in metres, not tens of km).
- Hiding a line by tapping its name; remembering the period; opening a week's activities from its point.
- Changing an activity's sport in the app.
- `Handcycle` and `Velomobile`: on no chart.
- The legal texts and `legalVersion`: no new data is stored, and it is shown only to its owner.

## Decisions

- 2026-12-23 (the plan): two charts under "Volume", from the stored activities, on the shared drawing, with its legend and
  box and no list of values; the API adds up exact metres on the stored local dates; no schema change; an axis in km from 0.
- 2026-12-23 (checked): the owner's archive has no gravel, MTB or e-MTB ride, so `strava-sport-types.json` stays as it is.
  A Polish archive with one would still import it without a type; its name is added once it is seen.
- 2026-12-23, Q1: a point is a week's total for 3 months and a month's for 1 year and All. Accepted: a new user's first
  month is a single marker under 1 year and All. Rejected: weeks always (over 50 points a year under All); a point per day
  or activity (shows how long the rides are, not how much the user rides).
- 2026-12-23, Q2: a week or month without the sport is 0 km, so a break shows as one. Rejected: joining its neighbours,
  which makes weeks off look like steady riding.
- 2026-12-23, Q3: the current week or month shows, named "This week" or "This month" in the box. Accepted: early in it
  every line ends in a drop. Rejected: finished ones only (a ride could take a month to appear); a dashed last stretch
  (each line would have to be drawn as two).
- 2026-12-23, Q4: e-bike rides get a sixth line, as the owner's archive has some and their km would show nowhere. This
  changes the plan, which left them out. Accepted: the bike chart is full. Rejected: one line with the e-MTB rides. As
  planned, trail and virtual runs count as runs; `Handcycle` and `Velomobile` are left out.
- 2026-12-23, Q5: a period switch per chart. Accepted: a year on all three takes three taps. Rejected: one for the page.
- 2026-12-23, Q6: a sport done before, but not in the period, keeps its name in the legend, without a line, so the legend
  is the same in every period. Rejected: no name; a line at 0, as several would lie on each other.
- 2026-12-23, Q7: the lines have the history's names, so a sport has one name in the app: "Hike" ("Wędrówka"), not "Trek".
  Accepted: on a phone the longest may be cut in the box, never in the legend.
- 2026-12-23, Q8: a chart without any of its sports isn't shown. Accepted: its card shows a spinner while the page loads,
  then goes. Rejected: a message about importing the archive, which not every user can do.
- 2026-12-23, Q9: the demo's activities stay as they are: one line on the bike chart, two on the other.

## Open questions

None.

## Scope changes

Applied when built.

**`project-scope.md`**

- **Progress**: a new "Distance charts" entry after the volume chart: the two charts and their sports, the point, the zeros,
  the current week or month, the periods, the rounding, the legend, the box, and when a chart isn't shown.
- **Strava → Activities in the history** and **Garmin → Sport**: a pointer to the charts, as the sport type decides the
  line.
- **Accounts → Demo accounts**: the demo's activities are on the distance charts.
- **Tech stack → Charts**: the distance charts use the same component.

**`docs/design/README.md`**: the distance charts join "Not in the mockups". Feature notes: `web/CLAUDE.md` and
`api/CLAUDE.md` (Progress), the Charts, Activities and Demo `CLAUDE.md` files.
