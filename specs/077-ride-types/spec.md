---
task: 77
status: approved
---

# 77. Gravel, road and MTB rides on their own lines

## Why

The bike chart (task 75) has lines for gravel and MTB rides, but the owner sees only ride, virtual ride and e-bike ride.
Every other ride in the imported Strava archive is a plain "Jazda", so 573 rides on 11 bikes share one line. The chart
should show how far the owner rode on gravel, on the road and off it, back to the first ride.

## Today

- **The chart** (`GET /api/progress/distances/bike`): six lines, one per sport type, and the bars of all rides. An
  activity's stored sport type alone picks its line. The app has six line looks, and all six are used here.
- **The archive import**: reads the sport from "Activity Type" ("Rodzaj aktywności") and stores it as a sport type. A new
  import overwrites every stored value of a row. The bike is in the file but is never stored.
- **Garmin**: `gravel_cycling`, `mountain_biking` and `e_bike_mountain` already get their own sport types; `road_biking`
  becomes a `Ride`. Only activities after connecting (2026-12-22) are read. An activity both sources have is stored once,
  the first copy staying.
- **The sport's name and icon** in the week and the history come from the same stored sport type.
- **The privacy policy** lists every value kept of an imported activity. The bike isn't one.

### What the owner's data says

Checked on 2026-12-23 in the owner's archive: `activities.csv`, `bikes.csv` and the ride files recorded by the devices.

- **The archive's types** are only Jazda (573), Jazda wirtualna (254) and Jazda na rowerze elektrycznym (34). Its "Typ"
  column is empty for all of them.
- **The bike** is named on 860 of the 861 rides, back to 2014.
- **The device's own type**, in the ride files, is what the Garmin Edge was set to. It is often missing or wrong:

| Bike (model)                      | Archive type | Rides |    km | Years     | Type in the ride files            |
| --------------------------------- | ------------ | ----: | ----: | --------- | --------------------------------- |
| Szosa (Giant TCR)                 | Ride         |   212 | 9,197 | 2017–2023 | none                              |
| Gravel (Kellys Soot 89)           | Ride         |   109 | 4,982 | 2023–2025 | **road 67**, none 34, gravel 8    |
| Staruszek (Giant GSR 200)         | Ride         |    54 | 1,091 | 2015–2026 | none 52, MTB 1, gravel 1          |
| Revolt (Giant Revolt)             | Ride         |    43 | 2,490 | 2026      | gravel 42, road 1                 |
| Trek Superfly 6                   | Ride         |    43 | 1,262 | 2017–2020 | none                              |
| Author Solution                   | Ride         |    42 | 1,280 | 2014–2017 | none                              |
| Madonka (Trek Madone)             | Ride         |    41 | 2,930 | 2025–2026 | road 41                           |
| Full (Trek Superfly FS 7)         | Ride         |    14 |   545 | 2017–2023 | none                              |
| Other                             | Ride         |     7 |   191 | 2015–2023 | none                              |
| Zimówka (Kellys Viper)            | Ride         |     5 |   263 | 2025–2026 | gravel 5                          |
| Góral (Canondale Scalpel)         | Ride         |     2 |   115 | 2026      | MTB 2                             |
| no bike                           | Ride         |     1 |   115 | 2026      | road 1                            |
| Elektryk (Trek Rail)              | E-Bike Ride  |    29 | 1,208 | 2025–2026 | e-MTB 29                          |
| Other                             | E-Bike Ride  |     5 |   173 | 2025–2026 | e-MTB 2, road 2, none 1           |
| Szosa (Giant TCR)                 | Virtual Ride |   254 | 7,417 | 2020–2026 | virtual (one ride has no file)    |

- So Garmin's types, which the plan recommended, would put most of the "Gravel" bike's rides on the road, and would leave
  everything before April 2024 as it is. Since the Revolt (2026) the Edge's type has been right.
- The e-bike line is really e-MTB rides: the Elektryk is an electric mountain bike, and the Edge says so each time.
- **Not checked**: what Strava's site shows for these rides, and whether a type was corrected later in Garmin Connect.
  Neither matters, as the bike decides (Q1).

## Behaviour

**Choosing a bike's kind**

- After an import, the "Activity archive" section of the Strava card in Settings lists the bikes in the file: each one's
  name, its number of rides and a choice of kind.
- The kinds: "As in the archive" (at first), Ride, Gravel Ride, Mountain Bike Ride, E-Mountain Bike Ride, E-Bike Ride.
- A choice is saved at once and applies to all the bike's imported rides. The chart, the week and the history then show
  them as that sport, with its name and icon. "As in the archive" gives back what the file said.
- The bike decides only for rides the archive calls Ride or E-Bike Ride. A virtual ride stays one, and so does a ride the
  archive itself calls gravel or MTB.
- Virtual rides aren't in a bike's number of rides. A bike with nothing to decide isn't listed.
- Without bikes, the section looks as it does today.

**Importing again**

- The choices stay, and apply to the new rides of a known bike. A new bike starts as "As in the archive".
- A bike renamed on Strava is a new bike, and its kind is chosen again. One no longer in the file goes.
- The owner imports the archive they already have once more, as today's stored rides have no bike.
- Deleting the imported activities deletes the bikes and the choices.

**Garmin**

- A Garmin ride keeps Garmin's type, as today: its list, as the app reads it, names no bike. A wrong one is corrected in
  Garmin Connect, and shows if the ride is from the last 14 days.

**The chart**

- The lines, looks and names stay as they are. "Ride" holds the road rides, and rides whose kind isn't known.
- The total of all rides doesn't change.

### Worked example

"Gravel" is set to Gravel Ride, "Szosa" to Ride and "Elektryk" to E-Mountain Bike Ride. The 109 rides on Gravel move from
the Ride line to the Gravel Ride line, the 212 on Szosa stay, its 254 virtual rides stay virtual, and the 29 on Elektryk
move to the E-Mountain Bike Ride line. All rides together stay the same in every week and month.

## Acceptance criteria

**The import**

- **AC-1** Given a Polish and an English archive, then each ride's bike is read; a run's shoes are not, and a ride without a
  bike has none. _(unit test)_
- **AC-2** Given an archive without the bike's column, then it is imported as today, without bikes. _(unit test)_
- **AC-3** Given stored rides without a bike, when the same file is imported again, then they get their bike and nothing is
  added or removed. _(API test)_
- **AC-4** Given chosen kinds, when an archive is imported again, then they still apply, to a known bike's new rides too; a
  new bike has none, and one missing from the file is gone. _(API test)_

**The kind**

- **AC-5** Given a bike with rides, e-bike rides, virtual rides and one the archive calls gravel, when its kind is chosen,
  then the first two take it and the others don't change. _(API test)_
- **AC-6** Given a chosen kind, when "As in the archive" is chosen, then each ride has the type the file gave it. _(API
  test)_
- **AC-7** Given the worked example, then the bike chart's lines move as it says and its totals don't; the week, the history
  and the export have the new sport type. _(API test)_
- **AC-8** Given Garmin rides, then no choice changes them. _(API test)_
- **AC-9** Given a kind not in the list, then a 400; a bike that isn't the user's, a 404; a demo user, a 403; no login, a
  401. _(API test)_
- **AC-10** Given the imported activities or the account are deleted, then the bikes and choices are too. The export has
  each ride's bike and the choices. No bike's name is logged. _(API test)_
- **AC-11** The contract is only added to. _(OpenAPI check)_

**The page**

- **AC-12** Given bikes, then the section lists each with its rides, in the right plural in both languages, and its kind;
  without bikes there is no list. _(web unit test)_
- **AC-13** Given a choice that can't be saved, then the list shows the stored kind again and says so. _(web unit test)_
- **AC-14** Given an import with two bikes, when one is set to Gravel Ride, then the Progress page has a Gravel Ride line, on
  an iPad-sized and a phone-sized viewport. _(end-to-end)_
- **AC-15** The privacy policy names the bike among the values kept, in both languages. _(web unit test)_
- **AC-16** After the deploy, the owner's archive imported again and the kinds chosen, the chart matches the table above.
  _(manual check: needs the owner's real data)_

## Out of scope

- Changing the sport of a single ride in the app, and the kind of a Garmin ride.
- Reading Garmin's history from before connecting, or the archive's ride files.
- Showing the bike in the history or on a chart of its own; distance per bike.
- Shoes, and `bikes.csv`: it names a default sport for only 4 of the 12 bikes, and Szosa's is "virtual ride".

## Decisions

- 2026-12-23 (checked): the archive never says gravel or MTB for the owner's rides, though the Revolt's default sport on
  Strava is a gravel ride. It does name the bike, on all but one ride.
- 2026-12-23, Q1: a past ride's kind comes from the bike the archive names. This changes the plan, which recommended
  Garmin's type. Accepted: it says what bike was ridden, not where, so a gravel bike's ride on tarmac is a gravel ride.
  Rejected: Garmin's type (goes back only to April 2024, and 67 of the 109 rides on the "Gravel" bike were recorded as road
  rides); by hand, ride by ride (up to 607 rides).
- 2026-12-23, Q2: a bike's kind is chosen in the Strava card, under the archive's import, so anyone who imports can do it
  and correct it without importing again. Rejected: a CLI command (owner only, each correction needs the server); a guess
  from the bike's name ("Madonka" says nothing).
- 2026-12-23, Q3: road rides stay on the "Ride" line. Accepted: a ride of unknown kind is there too. Rejected: a seventh
  line (a sport type Strava doesn't have, a seventh colour, an eighth row in the box); renaming the line (wrong for rides
  of unknown kind).
- 2026-12-23, Q4: the bike also decides for e-bike rides, so the Elektryk's past rides are on the line Garmin puts its new
  ones on. Rejected: plain rides only, which splits one bike over two lines.
- 2026-12-23, Q5: the privacy policy gets a new version, as it lists exactly what is kept. Accepted: every user accepts it
  again at the next visit. Rejected: changing the text under the same version.

## Open questions

None.

## Scope changes

Applied when built.

**`project-scope.md`**

- **Strava → Archive import**: the bike's name is kept for rides (it leaves the "never stored" list as "gear"); the bikes'
  kinds, what they apply to, and what a second import and a deletion do with them.
- **Strava → Activities in the week** and **in the history**: the sport shown is the bike's kind when one is chosen.
- **Progress → Distance charts**: "Ride" holds the road rides and those of unknown kind; the bike's kind decides the line.
- **Garmin → Sport**: a Garmin ride keeps Garmin's type.
- **Accounts → Export**: the bikes, their kinds and each ride's bike.
- **Non-functional requirements → Privacy**: the policy's new version.

Feature notes: the Activities and Settings `CLAUDE.md` files.
