---
task: 77
status: approved
---

# 77. Gravel, road and MTB rides on their own lines

## Why

The bike chart (task 75) has lines for gravel and MTB rides, but the owner sees only ride, virtual ride and e-bike ride.
Every other ride in the imported Strava archive is a plain "Jazda", so 573 rides on 11 bikes share one line. The chart
should show how far the owner rode on the road, on a gravel bike and on a mountain bike, back to the
first ride.

## Today

- **The chart** (`GET /api/progress/distances/bike`): six lines, one per sport type, and the bars of all rides. An
  activity's stored sport type alone picks its line.
- **The archive import**: reads the sport from "Activity Type" ("Rodzaj aktywności") and stores it as a sport type. A new
  import overwrites every stored value of a row. The bike and the tags are in the file but aren't read.
- **Garmin**: `gravel_cycling`, `mountain_biking` and `e_bike_mountain` already get their own sport types; `road_biking`
  becomes a `Ride`. Only activities after connecting (2026-12-22) are read.
- **The sport's name and icon** in the week and the history come from the same stored sport type.

### What the owner's archive says

Checked on 2026-12-23 in `activities.csv` and in the ride files recorded by the devices:

- **The type** is only Jazda (573), Jazda wirtualna (254) or Jazda na rowerze elektrycznym (34).
- **The bike's name** ("Sprzęt do aktywności fizycznej") is on 860 of the 861 rides. The column holds a run's shoes too.
  One name, "Góral ", ends with a space.
- **The tags** ("Oznaczenie") are `riding|virtual` on every virtual ride and `offroad|e_riding` on every e-bike ride. On the
  others, `riding|offroad` (59) doesn't say gravel or MTB, and `riding` alone (514) means "road, or never set": it is on 101
  of the 109 rides on Gravel and on 56 of the 57 on the two Superflys. Some also have `race`, `workout` or `with_kid`.

| Bike (model)                                     | Archive type | Rides | Becomes              |
| ------------------------------------------------ | ------------ | ----: | -------------------- |
| Gravel (Kellys Soot 89)                          | Ride         |   109 | Gravel Ride          |
| Revolt (Giant Revolt)                            | Ride         |    43 | Gravel Ride          |
| Zimówka (Kellys Viper)                           | Ride         |     5 | Gravel Ride          |
| Trek Superfly 6                                  | Ride         |    43 | Mountain Bike Ride   |
| Full (Trek Superfly FS 7)                        | Ride         |    14 | Mountain Bike Ride   |
| Góral (Canondale Scalpel)                        | Ride         |     2 | Mountain Bike Ride   |
| Szosa, Staruszek, Author Solution, Madonka, Other, none | Ride  |   357 | stays a Ride         |
| Elektryk, Other                                  | E-Bike Ride  |    34 | E-Mountain Bike Ride |
| Szosa                                            | Virtual Ride |   254 | stays a Virtual Ride |

## Behaviour

- Importing the archive gives each ride the kind of its bike, wherever it was ridden: a gravel bike's ride on tarmac is a
  gravel ride. The chart, the week and the history show it so, with that sport's name and icon.
- The bikes are a list in the code. A bike that isn't on it leaves its rides as the archive calls them.
- The bike decides only for what the archive calls a Ride. A virtual ride stays one.
- An e-bike ride tagged `offroad` and `e_riding` is an e-mountain bike ride, whatever the bike.
- The owner imports the archive they already have once more. No ride is added or removed; the 250 that change count as
  updated. Every later import does the same by itself.
- A new bike means a line in the code, a deploy and another import. New rides come from Garmin, which has the right type
  without it.
- Garmin's rides, the lines of the chart and the total of all rides don't change.

## Acceptance criteria

- **AC-1** Given rides on each bike of the list, one with a space after its name, then each has the kind in the table;
  a ride on another bike or on none stays a Ride. _(unit test)_
- **AC-2** Given a ride on a gravel bike tagged only `riding`, then it is a gravel ride. _(unit test)_
- **AC-3** Given a virtual ride on a bike of the list, or a ride the archive itself calls gravel or MTB, then its type
  doesn't change. _(unit test)_
- **AC-4** Given an e-bike ride with both tags, alone or among others, then it is an e-mountain bike ride; with one of them
  or none, it stays an e-bike ride. _(unit test)_
- **AC-5** Given a Polish and an English archive, then both columns are read; given one without them, or a row too short to
  reach them, then it is imported as today. _(unit test)_
- **AC-6** Given rides stored before this task, when the same file is imported again, then they get their new types, count
  as updated, and nothing is added or removed; a third import counts nothing. _(API test)_
- **AC-7** Given that import, then the bike chart has the kinds on their lines and the same total as before. _(API test)_
- **AC-8** After the deploy and the import, the chart's rides over all the years are the table above. _(manual check: needs
  the owner's real data)_

## Out of scope

- Choosing a bike's kind in the app, and changing the sport of a single ride.
- Storing the bike or the tags; distance per bike.
- The kind of a Garmin ride: Garmin's list, as the app reads it, names no bike.

## Decisions

- 2026-12-23, Q1: the bike decides a past ride's kind, not the road or the recorded type. Confirmed by the owner after the
  tags were found (Q6): what matters is which bike was ridden. Rejected: Garmin's type and the archive's `offroad` tag, which
  would put 101 of the 109 rides on Gravel, and nearly all on the Superflys, on the road.
- 2026-12-23, Q2, **replaced**: the bikes' kinds are a list in the code. The first answer was a choice in Settings, so that
  anyone who imports could make it; the owner is the only user. This saves a table, an endpoint, a list in Settings and a
  new privacy policy. Accepted: a new bike needs a change in the code, and another account with a bike of the same name
  gets the same kind.
- 2026-12-23, Q3: road rides stay on the "Ride" line, with the rides on bikes that aren't on the list.
- 2026-12-23, Q4, **replaced**: the tags, not the bike, make the past e-bike rides e-mountain bike rides. That covers the five
  on "Other" too.
- 2026-12-23, Q5, **replaced**: the privacy policy stays as it is, as nothing new is stored.
- 2026-12-23, Q7: with nothing of the bike stored, whether to know it by name or by number no longer matters: by name.
- 2026-12-23, Q8: Zimówka is a gravel bike here, as the Edge recorded all five of its rides. Author Solution and Staruszek
  aren't on the list: their rides stay on the "Ride" line.

## Open questions

None.

## Scope changes

Applied when built, in `project-scope.md`:

- **Strava → Archive import**: the bike and the tags are read to decide a ride's kind, and never stored.
- **Progress → Distance charts**: "Ride" holds the road rides and those on bikes that aren't on the list.

Feature notes: `api/src/Workouterr.Api/Features/Activities/CLAUDE.md`.

## Plan

A small task: the API only, with no change to its contract or the database.

**Approach.** The reader works the kind out while it reads a row, so what is stored is already right and every page that shows
an activity follows. The sport as the file wrote it ("Jazda") stays beside it, unchanged.

**Changes**, all in `Features/Activities/`:

- `ArchiveRideTypes` (new): the list of bikes with their sport types, and the rule: sport type, bike and tags in, sport type
  out. A static table in C#, as only code reads it.
- `StravaArchiveLanguage`: the two columns ("Activity Gear" and "Tags" in English), apart from the required ones, so a file
  without them isn't refused. The English headers come from the sample built by hand, not from a real archive.
- `StravaArchiveReader`: reads both, trims the bike's name, splits the tags on `|` and applies the rule.
- The sample archives stay as they are; the tests build their own rows.

**Tests**, each written first and seen failing: AC-1 to 4 in `ArchiveRideTypesTests` (new), AC-1's space and AC-5 in
`StravaArchiveReaderTests`, AC-6 and 7 in `StravaArchiveImportTests`, where the rows from before are imported from a file
without the two columns.

**Order of work**: 1. the rule (AC-1 to 4); 2. the columns and the reader (AC-5); 3. the second import and the chart (AC-6, 7);
4. the scope and the notes, then `dotnet build`, `dotnet test` and `dotnet format --verify-no-changes`.

**Deploy and risks**: no migration, no new contract, no configuration, any day. Nothing changes on screen until the archive is
imported again. Going back to the old version keeps the new types until the next import. The session screen isn't touched, so
`/ipad-check` isn't due.
