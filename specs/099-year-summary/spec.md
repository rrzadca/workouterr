---
task: 99
status: approved
---

# 99. A card on the start page sums up the current year

## Why

The start page says what was done this week, and the Progress page draws rides, walks and runs over time. Nowhere does the app
say in a few numbers how the year is going: how far the owner rode and hiked, how long they walked, how often they lifted. One
card answers that at a glance, on the page that opens first (the plan, task 99).

## Today

- **The start page** (`/`), from the top: the week card, then one of the session in progress, the plan's suggested routine, or
  a hint to set a plan. The page waits for the first week, the plan and the routines. When a week can't be loaded, its card
  shows no entries and the rest works; when the plan or the routines can't, a message with "Try again" takes the whole page.
- **The week card** reads the date again when the page is shown again, so a page left open moves on to the new week.
- **The nearest number** is the current year's bar on "Bike distance by year" (Progress): the six kinds of ride together, by
  local start date, added up from exact metres and rounded once to 0.1 km.
- **The activities** (Strava archive, Garmin) are stored with their sport type, distance, moving and elapsed time and elevation
  gain; any of these can be missing. Nothing adds up elevation or time yet.
- **Gym sessions** have no total either: the week and the history list them one by one.
- **The demo** has rides, runs and walks over about a year, and sessions over the last four weeks, all dated back from the day
  it was created. It has no hikes.

## Behaviour

**The card**

- A new card, "This year" ("Ten rok"), last on the start page, whatever stands above it: the session in progress, the suggested
  routine, or the hint.
- It has four parts, always in this order, each with its icon and name:

| Part                                   | Numbers                             | What counts                                               |
| -------------------------------------- | ----------------------------------- | --------------------------------------------------------- |
| Bike rides (Jazda na rowerze)          | distance (km), elevation gain (m)   | the six kinds of "All rides"                              |
| Hikes (Wędrówki)                       | distance (km), elevation gain (m)   | activities of the sport Hike                              |
| Walks (Spacery)                        | distance (km), total time (h, min)  | activities of the sport Walk                              |
| Weight training (Trening siłowy)       | the number of trainings             | finished gym sessions, and stored Weight Training activities |

- The parts stand side by side on an iPad, and two in a row on a phone.
- Thousands are separated as the language does it: "1,230.5 km" and "12,450 m" in English, "1230,5 km" and "12 450 m" in Polish,
  which separates from five digits on.
- A number of 0 is written, not left out: "0 km". The card has the same four parts on January 1 and for a new account.

**What counts**

- Everything that started in the current calendar year, each by its own local start date. The year is the one on the user's
  device, not the server's.
- A session in progress doesn't count until it is finished. A finished one counts even without a logged set, as it does in the
  week. An edited or deleted session, or a new import, shows the next time the page opens.
- An activity without a distance, an elevation gain or a time adds nothing to that number, and still adds its others.
- Values are added exactly and rounded once at the end, halves away from zero: distances to 0.1 km (at least 0.1 with any
  distance), elevation to whole metres, time to whole minutes. So the distance of rides is always that of the current year's bar
  on "Bike distance by year".

**Loading, failing, and the new year**

- The page doesn't wait for this card. Until its numbers arrive, the card is there with its title and a loading sign, so nothing
  above it moves.
- When it can't be loaded, only this card says so, with its own "Try again". The week, the session and Start work as ever.
- When the year changes with the page open, the card changes to the new year when the page is shown again, as the week does.

**For clients**: one new endpoint. No existing answer changes.

### Worked example

Seen on Saturday, December 26, 2026:

| Part            | This year                                                                                 | Card             |
| --------------- | ----------------------------------------------------------------------------------------- | ---------------- |
| Bike rides      | a ride of 58,340 m with 425.4 m up; a virtual ride of 5,610 m with 80.1 m up              | 64 km, 506 m     |
| Hikes           | 12,040 m without an elevation gain; 8,310 m with 412 m up                                 | 20.4 km, 412 m   |
| Walks           | 4,100 m in 2,780 s; 1,950 m in 1,520 s; 3,000 m without a time                             | 9.1 km, 1 h 12 min |
| Weight training | two finished sessions, one in progress, one Weight Training activity                      | 3                |

Rounding each one first would give 63.9 km and 505 m for the rides, 20.3 km for the hikes, and 1 h 11 min for the walks.

## Acceptance criteria

**The sums**

- **AC-1** Given the worked example's activities and sessions, then the answer has its numbers. _(API test)_
- **AC-2** Given a ride of each of the six kinds, a run, a snowshoe hike, a handcycle ride and an activity without a sport type,
  then the rides have the six and nothing else, and the other four are in no part. _(API test)_
- **AC-3** Given rides over two years, then the distance of rides equals the current year's bar of `GET
  /api/progress/distances/bike/years` for the same date. _(API test)_
- **AC-4** Given an activity and a session near midnight on New Year's Eve, whose UTC date is in the other year, then each counts
  in the year of its local date. _(API test)_
- **AC-5** Given an activity without a distance, an elevation gain or a time, or with 0, then it adds nothing to that number and
  its other numbers count. _(API test)_
- **AC-6** Given a session in progress, then it doesn't count; once finished it does, also without a logged set. _(API test)_
- **AC-7** Given nothing this year, or nothing ever, then every number is 0. _(API test)_
- **AC-8** Given another user's activities and sessions, then they never count; without a login, a 401; without a date, a 400.
  _(API test)_
- **AC-9** The contract is only added to. _(OpenAPI diff)_

**The card**

- **AC-10** Given numbers, then the card shows the four parts in order, each named and with its units, in English and in Polish
  ("20.4 km", "20,4 km"), and with thousands separated ("12,450 m", "12 450 m"). _(web unit test)_
- **AC-11** Given an answer of zeros, then all four parts are there, with 0. _(web unit test)_
- **AC-12** Given a session in progress, a suggested routine, or neither, then the card is last. _(web unit test)_
- **AC-13** Given the card's request is still open, then the rest of the page is already there. _(web unit test)_
- **AC-14** Given the request fails, then the rest of the page is there and works, the card says so, and its "Try again" asks only
  for the card. _(web unit test)_
- **AC-15** Given the page was opened on December 31, when it is shown again on January 1, then the card asks for the new year and
  no longer shows the old one's numbers. _(web unit test)_

**Whole flow**

- **AC-16** Given a new demo, then its start page has the card, with the numbers its own activities and sessions of this year add
  up to; it is whole, with no sideways scroll: in English and the light theme, and in Polish and the dark one, on an iPad-sized
  and a phone-sized viewport. _(end-to-end; the expected numbers are added up from the demo's data, as a fixed one would fail
  each January)_
- **AC-17** After the deploy, the owner's rides equal the current bar on the Progress page, and the hikes, walks and trainings look
  right against the history. _(manual check: needs the owner's real data)_

## Out of scope

- Runs, swims and every other sport; a total of all sports.
- Earlier years, a comparison with last year, and yearly goals.
- Opening the activities behind a number.
- More demo data: no hikes are added, so the demo shows 0 for them.
- The legal texts and `legalVersion`: nothing new is stored.
- **Noticed on the way**: the same gym training can be stored twice (Q2). The archive import drops a watch recording only when it
  starts within 60 seconds of the session, while Garmin's sync drops any that overlaps it. A recording started three minutes
  before the session is therefore left out from Garmin, and then added by the next Strava archive. The week, the history and the
  fitness chart have the same problem today, so the fix belongs in the import: task 101.

## Decisions

From the plan (2026-12-26):

- Four parts: rides and hikes with distance and elevation gain, walks with distance and total time, weight training with the
  number of trainings. The API adds them up, in one new endpoint.

Found while reading the code (2026-12-26), with no choice left:

- An activity dated later this year than today counts, as it does in the current year's bar, or the two would disagree.
- A finished session without a logged set counts: the week marks its day too.
- A new account and a demo in January show zeros. The end-to-end test works out its numbers from the demo's own data.

From the owner's answers (2026-12-26), all as recommended:

- Q1: the six kinds of "All rides" count, so the card and the current year's bar give one number. Accepted: the elevation includes a
  virtual ride's simulated climbing and an e-bike's assisted one. Rejected: only rides outdoors without a motor.
- Q2: every stored Weight Training activity counts beside the sessions. Accepted: until the archive import is fixed, in a task of
  its own, a recording it let in beside its session counts as two, as in the week and the history. Crossfit, HIIT and Workout
  activities don't count. Rejected: leaving out overlaps on this card only; counting the app's sessions only.
- Q3: a walk's time is its moving time, as in the week and the history; a walk without one adds no time. Rejected: the elapsed
  time, also as a fallback.
- Q4: a part with nothing this year shows 0, so the card keeps its shape. Rejected: leaving the part out.
- Q5: the card stands last, so Start stays where it is. Accepted: on a phone it may need a scroll. Rejected: directly under the
  week.
- Q6: it is called "This year" ("Ten rok"), like "This week" above it. Rejected: the year itself.
- Q7: a card that can't be loaded says so, with its own "Try again". Rejected: no card; zeros, which would be false.
- Q8: thousands are separated on this card. Accepted: the charts write the same distance without a separator. Rejected: writing
  numbers as the rest of the app does.

## Open questions

None.

## Scope changes

To apply to `project-scope.md` when built:

- **Session tracking → the start page**: a new entry for the "This year" card: its place, its four parts, what counts, the zeros,
  the rounding, the separated thousands, how it loads and fails, and the change of year.
- **Progress → Distance charts**, "Bike distance by year": the current year's bar is the distance of rides on the start page's card.
- **Strava → Activities in the week**: the stored rides, hikes, walks and Weight Training activities also count on the card.
- **Accounts → Demo accounts**: the demo has the card, without hikes, and almost empty in January.
