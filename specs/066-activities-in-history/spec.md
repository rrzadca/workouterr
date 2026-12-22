---
task: 66
status: approved
---

# 66. Strava activities in the history

## Why

Since task 64 the start page's week shows the stored activities (from the Strava archive, and from Garmin since task
65), but only a week at a time, and only four of the values kept for each. The History page still answers "what have I
done?" for the gym alone. This task puts the activities in it, among the sessions, with their stored details (scope:
Session tracking → Session history; Strava → Activities in the week; Garmin).

## Today

- **History page** (`features/history/`): loads every finished session in one answer (`GET /api/sessions`, latest
  first) and lists them by month beside the chosen one, which it loads by ID (`GET /api/sessions/{id}`). It opens on
  the latest session. Edit and Delete are in the chosen session's card. The page also loads all exercises, which the
  session's card needs; if any of these requests fails, the whole page shows an error with Try again.
- **Activities API**: `GET /api/activities?from=&to=` answers a range of local dates, earliest first, both dates
  required so that no client reads everything by accident (task 64). It gives the ID, name, sport, start, local date,
  distance and moving time. No endpoint answers a single activity.
- **Stored but shown nowhere**: the source, elapsed time, elevation gain, average and max heart rate, calories, the
  commute flag and the local start time. Only the data export has them. All but the source and the start can be
  missing; Garmin never gives the commute flag, and the Strava archive writes 0 for some values a sport doesn't have.
- **How many**: the owner's archive has 1,159 rows, about 1,030 of them imported (task 63). They far outnumber the gym
  sessions and go back years before the first one.
- **Formatting**: the week card already writes an activity's icon, sport, distance and moving time
  (`home/week-card/activity-format.ts`, `sports.ts`).

## Behaviour

**The list**

- History lists finished sessions and stored activities together, by month, latest first. Each is on the local date
  it started on, as in the week card, and a day's entries are in start order, latest first. A month's heading appears
  once.
- An activity's row has the date tile a session's has, the activity's name with its sport's icon, and under it the
  sport, distance and moving time ("Ride · 34.7 km · 1 h 32 min"), written as in the week card and without what is
  missing. Session rows don't change.
- The page opens on the latest entry, whichever kind it is. After a session is deleted, the next entry in the list is
  shown, as today.
- A filter above the list offers All, Sessions and Activities. It opens on All each time. When the entry shown is
  filtered out, the first one of the filtered list is shown.
- A user without activities, a demo user included, sees the page as it is today: no filter, the same list, and the same
  message when there are no sessions either.

**An activity's card**

- Picking an activity shows its card where a session's is: its name; the full date and the start time on its own clock;
  its sport with the icon; and its values, each with a label: distance, moving time, elapsed time, elevation gain,
  average heart rate, max heart rate and calories.
- A missing value, or one that is 0, has no line. A commute has a "Commute" badge. An activity with no values shows only
  its name, date, sport and source.
- The card names the source: "Imported from the Strava archive" or "From Garmin Connect".
- It is read only: no Edit or Delete, and not the note about targets and rotation that a session's card ends with.

**When something fails**

- The list appears once both sessions and activities have arrived or failed, so it never jumps.
- If only one of them loads, the page lists it, with a notice above the list saying what is missing and a Try again that
  loads only the failed part. There is no filter meanwhile. The exercises count as part of the sessions, which
  can't be shown without them. If both fail, the page shows its error as today.
- If an activity's details fail to load, the card says so and offers Try again. If the activity is gone (a Garmin sync
  or a new import removed it while the page was open), the card says it is no longer stored.

## Acceptance criteria

**API**

- **AC-1** Given activities over several years, when a client asks for `GET /api/activities` with no dates, then it
  gets all of them, earliest first; with only `from` or only `to`, those from or up to that date, included. _(API
  test)_
- **AC-2** Given a client that sends both dates, then the answer is what it is today; a range that ends before it starts
  and a value that isn't a date are still 400. _(API test, the existing ones kept)_
- **AC-3** Given a stored activity, when its owner asks for `GET /api/activities/{id}`, then the answer has its name,
  sport (a readable form of Garmin's key), sport type, source, local date and local start time, distance, moving and
  elapsed time, elevation gain, average and max heart rate, calories and commute flag, with null for each missing
  value. _(API test, one activity from each source)_
- **AC-4** Given another user's activity, then the list leaves it out and its ID answers 404, as an unknown ID does, for
  a demo user too; a logged-out request gets 401. _(API test)_
- **AC-5** The OpenAPI document changes in a compatible way only: the two dates become optional, and an endpoint and its
  response are added. The generated client accepts the answers for an activity from each source. _(contract checks, and a
  web unit test that parses both)_

**The list**

- **AC-6** Given a month with sessions and activities, when the page shows it, then they are in one list under one
  heading, latest first, each on its own local date; that holds when entries from different time zones fall around the
  turn of a month. _(web unit test)_
- **AC-7** Given activities with and without a distance and a moving time, then each row shows the icon, name, sport and
  the values it has, in English and Polish. _(web unit test)_
- **AC-8** Given an activity later than the latest session, then the page opens on the activity; given a session deleted
  between two entries, then the next entry in the list is shown, also when it is an activity. _(web unit test)_
- **AC-9** Given both kinds, when the user picks Sessions or Activities, then only those are listed, under the months
  that have any, and an entry filtered out is replaced in the card by the first one listed. _(web unit test)_
- **AC-10** Given a user without activities, then there is no filter and the page is as today, the empty message
  included; given activities but no sessions, then the activities are listed. _(web unit test)_

**The card**

- **AC-11** Given an activity with every value, then its card shows them all with labels and units, in both languages,
  with the commute badge and the source, and has no Edit, no Delete and no note about targets. _(web unit test)_
- **AC-12** Given an activity with missing values and zeros, then those have no line, and nothing reads "0", "null" or an
  empty label. _(web unit test)_
- **AC-13** Given a session is picked after an activity, or the reverse, then the card shows the one picked last, never
  the one before while it loads. _(web unit test)_

**Failures**

- **AC-14** Given only the activities, only the sessions or only the exercises fail, then the other kind is listed with
  the notice, and Try again asks only for what failed; given both kinds fail, then the page shows its error.
  _(web unit test)_
- **AC-15** Given an activity's details fail, then the card offers Try again; given a 404, then it says the activity is
  no longer stored. _(web unit test)_

**Whole flow**

- **AC-16** On an iPad-sized viewport, a user with a finished session imports an archive, opens History, picks the
  imported activity and sees its details with no Edit or Delete, then picks the session and can edit it as before.
  _(end-to-end, both iPad projects)_
- **AC-17** With the owner's full archive, the page opens and scrolls without a noticeable delay on the real iPad.
  _(manual, after the deploy: needs the real data and device)_
- **AC-18** Every check `deploy.sh` runs passes. _(the checks)_

## Out of scope

- Editing or deleting an activity, linking to it on Strava or Garmin Connect, maps, laps and charts.
- Values worked out from the stored ones (average speed, pace) and totals per month or year.
- Filtering by sport, and searching.
- The week card's entries (task 67) and opening an entry from it (task 68).
- The page's layout on a phone. The code gives it the iPad's two columns at every width, so the card has little room
  there; that is so today and stays as it is.

## Decisions

- 2026-12-21 (task 63): stored activities only; nothing is read from Strava's API.
- 2026-12-22 (task 64): the local date an activity counts on, the wording of its sport, distance and moving time, and
  the icon per family of sports are the week card's, reused here.
- No new consent: the privacy policy already covers the imported activities, and showing more of the stored values to
  their owner stores and sends nothing new, so `legalVersion` stays.
- 2026-12-22, Q1: the card shows every stored value and leaves out what is missing or 0, a true zero included. Rejected:
  a dash for each missing value (a yoga class would be mostly dashes); a shorter set of values.
- 2026-12-22, Q2: the card names the source in one line, as that is where a wrong value is corrected. Rejected: no source;
  the source in the list too (its rows are tight in portrait).
- 2026-12-22, Q3: `GET /api/activities` makes both dates optional, like `GET /api/sessions`, and the page reads every
  activity in one request. This drops task 64's guard against reading everything by accident. Paging can come later as
  more optional parameters. Rejected: loading by page or year (two lists loaded to different depths are hard to merge,
  and the filter would work on half a list); one endpoint for both kinds.
- 2026-12-22, Q4: the details come from a new `GET /api/activities/{id}`, asked when an activity is picked, with the local
  date and local time as two fields (the generated schema refuses the export's `localStartedAt`). Rejected: the extra
  values in the list's answer, which the week reads too.
- 2026-12-22, Q5: a filter, All / Sessions / Activities, always opening on All, only for a user with activities. Rejected:
  remembering the choice (a forgotten filter looks like missing data); no filter.
- 2026-12-22, Q6: when one of the two fails, the other shows with a notice and Try again. Rejected: showing it silently,
  as the week card does; an error for the whole page.
- 2026-12-22, Q7: opening an entry from the week card is a task of its own (68), after task 67 redraws the entries, for
  sessions and activities alike. Rejected: doing it here, for activities only or for both.
- 2026-12-22: the page opens on the latest entry of either kind.

## Open questions

None.

## Scope changes

- **Session tracking → Session history** gains: "The stored activities (Strava archive, Garmin) are listed among the
  sessions, by month on their local start date, latest first (task 66). A filter shows all, sessions or activities, for
  a user who has activities. If one of the two fails to load, the other shows with a notice."
- **Strava** gains, after Activities in the week, "**Activities in the history** (task 66): the History page lists every
  stored activity with its icon, name, sport, distance and moving time, as in the week. Picking one shows its card, read
  only: start date and local time, sport, distance, moving and elapsed time, elevation gain, average and max heart rate,
  calories, a commute badge, and the source. A value that is missing or 0 is left out."
- **Garmin**, the introduction: "show in the week by themselves" becomes "show in the week and the history by
  themselves".
