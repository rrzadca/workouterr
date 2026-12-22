---
task: 64
status: approved
---

# 64. Strava activities in the week

## Why

The start page's week card answers "what did I do this week?", but only for the gym. The owner also rides, hikes, runs
and walks, and since task 63 those activities are stored (imported from the Strava archive) without being shown
anywhere. This task puts them in the week, under their days beside the gym sessions (scope: Strava → Activities in the
week, decided 2026-12-19; stored activities only, decided 2026-12-21).

## Today

- **Stored activities** (`activities` table, task 63): name, the sport as the archive writes it ("Jazda"), Strava's
  sport type when the name is known (`Ride`; null otherwise), the UTC start, the local start with an index on user and
  local start made for this task, distance in metres, moving time in seconds, and more. No endpoint reads them; only
  the data export does. The archive writes a distance of `0.0` for sports without one (weight training), and it is
  stored as 0, not as "none".
- **API, the week's sessions**: `GET /api/sessions?from=&to=` (task 62) answers the finished sessions of a range of
  local dates as a **bare JSON array**. An array has no room for an optional field, so the plan's "an optional field"
  can't be added to it (Decisions, Q1). `/api/activities/strava-archive` is the only activities route;
  it answers demo users 403.
- **Web, week card** (`features/home/week-card/`): `WeekNavigation` holds the shown week and asks for its sessions;
  `weekDays` puts each session under its day. A day with a session has a tick. Its entries (routine, duration, sets)
  show under the day on a wide card, in columns about 100 px wide, and in a list under the week on a phone. The start
  page waits for the first week's answer; a failed week shows its days without entries.
- **Icons**: Lucide path data in `core/icons.ts`. Of the sport icons below, only `dumbbell` is there.

## Behaviour

- The week card lists the shown week's stored activities under the day each started on (its stored local start date),
  on the current week and on any earlier one. On a phone they are in the list under the week, like the sessions.
- An entry shows the sport's icon, the activity's name as written on Strava, its sport, its distance and its moving
  time: "Morning loop · Ride · 34.7 km · 1 h 32 min".
  - The distance is in km with at most one decimal, in the app's number format ("34,7 km" in Polish). An activity with
    no distance, or a distance of 0, shows none; one too short to round to 0.1 km shows "0.1 km".
  - The moving time is written like a session's duration. An activity without one shows none.
- The day's tick still means a finished gym session. A day with only activities keeps its number, unticked, and screen
  readers don't hear "session finished" for it.
- A day's entries, sessions and activities together, are in the order they started.
- A long name wraps and is cut after three lines on a wide card, like a routine's name.
- A user with no activities sees the card exactly as today. A demo user has none, and gets an empty answer.
- An imported weight training activity (recorded on a watch, or from before Workouterr) shows like any other activity,
  with no tick. Workouterr's own uploads were left out at the import (task 63), so a session doesn't show twice.
- An entry is text only: nothing opens when it is tapped, like a session's entry today.
- After an import or a deletion in Settings, the start page shows the change on its next visit, as it reads the week
  each time.

## Acceptance criteria

- **AC-1** Given activities on several local dates, when a client asks for the activities from 2026-12-14 to
  2026-12-20, then the answer holds exactly those whose stored local start falls on those dates, both included: 23:30
  on the 20th is in and 00:30 on the 21st is out, whatever their UTC dates. Earliest start first. _(API test)_
- **AC-2** Given another user's activities in the range, then they are not in the answer; a logged-out request gets
  401; a demo user gets an empty list, not 403. _(API test)_
- **AC-3** Given a range that starts after it ends, a missing date or a value that isn't an ISO date, then the API
  answers 400 Problem Details. _(API test)_
- **AC-4** The OpenAPI document and the generated client only gain things; `GET /api/sessions` is unchanged.
  _(contract checks: `check-openapi.sh`, `check-api-client.sh`)_
- **AC-5** Given a week with a session and activities, when the card shows it, then each activity is under its local
  day with its icon, name, sport, distance and moving time, in start order with the day's sessions, in the wide card's
  columns and in the phone's list. _(web unit test)_
- **AC-6** Given a day with only activities, then it has no tick and its screen reader text has no "session finished".
  _(web unit test)_
- **AC-7** Given a week without activities, then the card shows what it shows today. _(web unit test)_
- **AC-8** Distances and times read right in English and Polish: 34709 m is "34.7 km" / "34,7 km", 1050 m is
  "1.1 km", 0 m and none show no distance, 30 m is "0.1 km"; 5548 s is "1 h 32 min" / "1 godz. 32 min"; no moving time
  shows none. _(web unit test)_
- **AC-9** Every sport type the API can store has an icon and a name in both languages; an unknown sport shows the
  general icon and its name as the archive wrote it. _(web unit test against `strava-sport-types.json`)_
- **AC-10** Given the activities fail to load, then the card shows the week's sessions and ticks, with no error; given
  the sessions fail, it still shows the activities. _(web unit test)_
- **AC-11** Given a move to another week, then its entries appear together once both answers have arrived or failed,
  the card is busy until then, and an answer for a week already left never shows. The page's first load waits the same
  way. _(web unit test)_
- **AC-12** On an iPad-sized viewport, a user imports an archive, goes back to a past week and sees its activities under
  their days. _(end-to-end, both iPad projects)_
- **AC-13** Every check `deploy.sh` runs passes. _(the checks)_

## Out of scope

- Garmin activities (task 65). They will be rows in the same table, so this endpoint and card show them unchanged once
  their sports are mapped.
- Opening an activity, linking to it on Strava, and showing its other stored values (elevation, heart rate, calories).
- Weekly totals and any other analysis.
- Hiding an activity recorded on a watch during a Workouterr session but started more than 60 seconds apart from it
  (task 63's rule for own uploads). If it turns out to happen, it is a rule for the import, not for the week.

## Decisions

- 2026-12-19 (scope): name, sport with an icon, distance in km and moving time, under the local start date; the tick
  marks gym sessions only.
- 2026-12-21 (task 63): stored activities only; nothing is read from Strava's API.
- 2026-12-21 (task 62, Q2): a week is asked for by its Monday-to-Sunday local dates, `from` and `to`, both included.
- No new consent: the privacy policy already names these activities and what is stored of them. Showing them to their
  owner stores and sends nothing new, so `legalVersion` stays.
- 2026-12-22, Q1: the week's activities come from a new `GET /api/activities?from=&to=`, both dates required; the card
  sends it beside the sessions' request. Each endpoint stays about one thing, and Garmin and later analysis can reuse
  it. Requiring the dates keeps a client from pulling every activity by accident, and making them optional later is
  compatible. Rejected: one `GET /api/week` with both (repeats the sessions' range query, serves one card, fails as a
  whole).
- 2026-12-22, Q2: the sport is written in the app's language, from its sport type (57 names in English and Polish; the
  owner reviews the Polish ones no archive has shown yet). An unknown sport shows as the archive wrote it. Rejected:
  always as the archive wrote it ("Jazda" in the English app, and Garmin's sports come as codes).
- 2026-12-22, Q3: one icon per family of sports (Lucide), as in the table below; the sport's name beside it tells a run
  from a walk. Rejected: icons only for the sports in the owner's archive.
- 2026-12-22, Q4: a day's entries are in start order, sessions and activities mixed. Rejected: sessions first.
- 2026-12-22, Q5: the card waits for both answers and shows them together; if one fails, it shows the other. Rejected:
  each as it arrives (the list jumps).

| Icon            | Sports                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------ |
| `bike`          | every ride (road, gravel, mountain, e-bike, virtual), handcycle, velomobile                |
| `footprints`    | walk, run, trail run, virtual run                                                          |
| `mountain`      | hike, rock climb                                                                           |
| `waves`         | swim, rowing, virtual row, canoe, kayak, stand up paddling, surfing, kitesurf, windsurf, sail |
| `mountain-snow` | alpine, backcountry and Nordic ski, snowboard, snowshoe                                    |
| `dumbbell`      | weight training, Crossfit, HIIT                                                            |
| `activity`      | everything else (workout, yoga, ball games, skating, …) and unknown sports                 |

## Open questions

None.

## Scope changes

- **Strava → Activities in the week**, the bullet on what each activity shows, becomes: "Each activity shows its name
  (as written on Strava, not translated), its sport in the app's language with an icon per family of sports (an unknown
  sport as the archive wrote it, with a general icon), its distance in km with at most one decimal (none when there is
  none or it is 0) and its moving time, under its day like a session (in the list under the week on a phone), in start
  order with the day's sessions (task 64). It counts on its stored local start date." This also drops "in the time zone
  Strava reports for it", which the archive doesn't carry (task 63 dates it in the importing device's zone).
- **Session tracking → the week card**, the line on reading a week: "Strava activities" becomes "stored activities,
  from `GET /api/activities` by the same dates; if one of the two fails, the other still shows (task 64)".
- **Strava → Connection**: drop the `activity:read_all` scope, the sentence on optional reading and the offer to
  reconnect "so the week can show them". They served the live read that task 63 replaced, were never built (the app asks
  for `activity:write` only), and nothing needs them now.
