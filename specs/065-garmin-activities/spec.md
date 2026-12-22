---
task: 65
status: done
---

# 65. Garmin activities

## Why

The week card shows the activities of the imported Strava archive (tasks 63 and 64), so it stops at the day the archive
was made. New ones should arrive without requesting an archive each time. Strava's API can't supply them (its API
Policy forbids storing them: `project-scope.md`, Strava → Activities in the week, decided 2026-12-21). The owner's
activities are all in Garmin Connect: recorded on the Epix 2 and the Edge 530, or sent there by indoor cycling apps.
Garmin opened an official Personal API to individuals in autumn 2026, so the app can read them from there.

## Today

- **Stored activities** (`activities`, `Features/Activities/`): source-neutral, unique by user, source and the source's
  ID. The only source is `STRAVA_ARCHIVE`. `time_zone` is required, and the export's `timeZone` is never null.
- **The week** (`GET /api/activities?from=&to=`) reads every source, so a Garmin row shows with no change to it. The
  card names a sport and picks its icon from Strava's sport type; without one it shows the source's text.
- **The archive import** treats the file as the whole truth for its own rows and never touches another source. It
  leaves out Workouterr's own uploads (the recorded ID, or weight training starting within 60 s of a finished session).
- **Background work**: `ScheduledJobsWorker` runs cleanup jobs at start and once a day; `StravaUploadWorker` runs its
  own rounds. Strava's tokens are stored encrypted with Data Protection.
- **CLI**: the owner creates accounts with `user create <email>`, inside the API's container.
- Nothing in the app talks to Garmin.

### What Garmin gives

From Garmin's Personal API FAQ, its official Python client and its OpenAPI document (a copy kept in a third-party PHP
client), read on 2026-12-22, and a read-only check with the owner's key the same day (Decisions, Q1).

- **Key**: created by the user at https://connect.garmin.com/app/settings/personalApiToken, with no application. It
  is shown once and lasts 30, 90 or 180 days or one year. It can't be renewed, only replaced; Garmin emails about a week
  before it ends.
- **Access**: `POST /personalapitoken-service/personal-api/personal-api-key/token` on
  `https://personal.connectapi.garmin.com`, with `Authorization: ApiKey <key>`, answers an access token valid for 24
  hours. There is no refresh token: the key is exchanged again.
- **Pull only**: Garmin never calls us.
- **Activities**: `GET /activitylist-service/activities/search/activities`, filtered by local start date (`startDate`,
  `endDate`) and paged (`start`, `limit`). The list alone carries what we store: ID, name, type, start in UTC and in
  local time, distance (m), moving, timer and elapsed duration (s), elevation gain (m), average and maximum heart rate
  and calories. It gives **no time zone**, only the two starts, and no commute flag.
- **Limits**: they exist, but Garmin gives no numbers and may throttle without notice.
- **Terms**: the key "may be used only by you in connection with applications, services, or tools that you develop or
  operate for your own use", and may not be shared "with any third party". Use must be personal and non-commercial;
  storing and analysing one's own data is allowed. The key terms were read from a text file on Garmin's site, not from
  the page that asks to accept them: **read them there before accepting**.
- **Checked with the owner's key**: the list goes back to April 2024, and holds the devices' activities and the rides
  MyWhoosh sent. No Zwift ride was among the five newest virtual rides, so Zwift is unconfirmed. The one ride compared
  with the Strava archive has the same UTC start, to the second, and the same distance.
- **Types**: 16 parent types and 140 types under them (`garmin-activity-types.md`, beside this file). Some keys end in
  a version or group mark (`kayaking_v2`, `skating_ws`).

## Behaviour

- **One account only.** Garmin's terms rule out other users giving their keys to this server, so the owner connects
  their own account with the CLI, and no other user sees anything about Garmin.
- **Connecting**: `garmin connect <email>` asks for the key without showing it, checks it with Garmin, stores it
  encrypted and says so. A key Garmin refuses changes nothing. Running it again replaces the key and keeps the
  activities and the moment of connecting.
- **Only new activities**: those that started after the account was connected. Nothing earlier is fetched; a newer
  Strava archive fills the days between the last import and connecting. Disconnecting and connecting again starts from
  the new moment, and the activities already stored stay.
- **Syncing**: every 10 minutes, and on **Sync now**, the API reads the last 14 days from Garmin. New activities are
  added, changed ones (a new name, a corrected distance) updated, and ones deleted in Garmin Connect removed. A change
  to an older activity isn't noticed. After a gap (the server or the key was out for more than 14 days) the sync goes
  back to the last successful one, never to before the account was connected.
- **What is stored**: Garmin's ID, name, type, UTC and local start, UTC offset, distance, moving time (the timer's time
  when Garmin gives no moving time), elapsed time, elevation gain, average and maximum heart rate and calories.
  Descriptions, location, power and everything else in the answer are never stored.
- **Sports**: Garmin's types are mapped to the sport types the app already has, so they show the same names and icons.
  A type without a match of its own takes its parent's (`cyclocross` → a ride, `ultra_run` → a run). With neither, it is
  stored without a sport type and shows as a readable form of Garmin's key, without its `_v2` or `_ws` mark
  (`horseback_riding` → "Horseback riding").
- **The same activity in the archive and in Garmin** (starts within 60 s of each other) is stored once: the copy stored
  first stays. The sync skips what the archive has, and an import skips what Garmin has.
- **Strength training recorded on the watch during a Workouterr session** is left out: the session is already in the
  week. Strength training at another time shows like any activity.
- **The week card** lists Garmin activities like the archive's. The day's tick still marks gym sessions only.
- **Settings** shows a Garmin card to the connected account only: when the last sync succeeded, **Sync now**, and, when
  Garmin refuses the key, that a new one is needed and the command to run.
- **When Garmin fails** (down, throttled, an answer that can't be read), nothing stored changes and the next round tries
  again; when throttled, the syncs pause for an hour. A refused key stops the syncs until it is replaced.
- **Disconnecting**: `garmin disconnect <email>` deletes the key and keeps the activities; with `--delete-activities`
  it deletes them too. Deleting the account deletes everything. The key itself is deleted in Garmin Connect.
- **The export** carries Garmin activities in `activities` with source `GARMIN`; the key is not in it.
- **Logs** carry the user ID, counts and Garmin's status code only: never the key, a token or an activity's values.

## Acceptance criteria

API tests run against a fake Garmin, like `FakeStrava`.

- **AC-1** Given a valid key, when `garmin connect` runs, then the key is stored encrypted and the command confirms
  it; the key appears in neither the output nor the logs. _(API test)_
- **AC-2** Given a key Garmin refuses, or an unknown or demo account, then the command fails with the reason and an
  existing connection is unchanged. _(API test)_
- **AC-3** Given a Garmin activity, when it is synced, then every value listed under "What is stored" is kept, the local
  start is Garmin's own, and nothing else from the answer is. _(API test)_
- **AC-4** Given an activity without moving time, distance or heart rate, then its moving time is the timer's and the
  others are null. _(API test)_
- **AC-5** Given stored Garmin activities, when a sync finds one renamed, one new and one gone within its 14 days, then
  they are updated, added and removed; one from before those days stays. _(API test)_
- **AC-6** Given an activity that started before the account was connected, then it isn't stored, and one stored by an
  earlier connection isn't removed; given a replaced key, the moment of connecting stays. _(API test)_
- **AC-7** Given more activities than one page, then all are stored; given a later page that fails, nothing changes.
  _(API test)_
- **AC-8** Given an account connected 60 days ago and last synced 30 days ago, then the next one reads from that day.
  _(API test)_
- **AC-9** Given an archive activity starting within 60 s of a Garmin one, then the sync doesn't store the Garmin copy;
  at 61 s it does. _(API test)_
- **AC-10** Given a stored Garmin activity, when an archive with the same activity is imported, then that row isn't
  stored or counted and the Garmin one is unchanged. _(API test)_
- **AC-11** Given strength training overlapping a finished session of the user, then it isn't stored; strength training
  that doesn't overlap one, and a ride that does, are. _(API test)_
- **AC-12** Given a connected account, then a sync is due every 10 minutes; with none, Garmin is never called. _(API
  test, fake clock)_
- **AC-13** Given Garmin answers 429, 500 or something unreadable, then nothing stored changes and the next round tries
  again (after a 429, an hour later); given it refuses the key, the connection needs a new key and later rounds don't
  call Garmin. _(API test)_
- **AC-14** Given an access token Garmin no longer accepts, then the key is exchanged once more and the sync goes on.
  _(API test)_
- **AC-15** `garmin disconnect` keeps the activities, and with `--delete-activities` deletes them; archive activities
  stay in both. _(API test)_
- **AC-16** Account deletion removes the connection and its activities. The export carries the activities with source
  `GARMIN`, and not the key. _(API test)_
- **AC-17** The connection endpoint answers a user without a connection, demo users included, that there is none, and
  their Sync now gets 404; no answer ever holds the key. _(API test)_
- **AC-18** Every Garmin type in the mapping leads to a sport type the app has; a type without its own
  match takes its parent's; one with neither gives a readable name without `_v2` or `_ws`. _(unit test)_
- **AC-19** The card is absent without a connection; with one it shows the last sync, runs Sync now, and shows a failed
  sync and a refused key. _(web unit test)_
- **AC-20** The OpenAPI document and the generated client only gain things. _(contract checks)_
- **AC-21** In production, a new activity from the owner's watch shows in the week card on the iPad within about 10
  minutes of reaching Garmin Connect, and a MyWhoosh ride does too. _(manual check: needs
  the real key and devices)_

## Out of scope

- Garmin for other users: it needs Garmin's business programme.
- Activity files (FIT), GPS tracks, laps, power, training load, and health data such as sleep, steps and HRV.
- Sending gym sessions to Garmin (the Personal API only reads).
- A ride recorded twice in Garmin itself (by Zwift and by the Edge): both show until one is deleted in Garmin Connect,
  and the sync then removes it.
- The legs of a multisport activity: Garmin's list gives the whole as one activity.
- Setting up Zwift's and MyWhoosh's link to Garmin Connect, done in those apps.
- Totals and analysis: later tasks.

## Decisions

- 2026-12-21 (task 63): activities after the archive come from Garmin's official API into the same table, with source
  `GARMIN`.
- 2026-12-22 (owner's note in the plan): indoor rides come through Garmin Connect; Workouterr doesn't connect to Zwift
  or MyWhoosh.
- 2026-12-22, Q1: the check with the owner's key found every field the task needs, in the documented formats, and
  MyWhoosh's rides, so the design stands.
- 2026-12-22, Q2: the key is set by a CLI command and stored encrypted in the database. Only the owner can run it, which
  fits Garmin's terms, and the key goes with the account. Rejected: the server's `.env` (must also name the account, and
  a new key means a restart); a field in Settings (other users giving their keys would break the terms).
- 2026-12-22, Q3: no history, only activities that start after connecting. Rejected: from the archive's newest activity
  on; everything Garmin has.
- 2026-12-22, Q4: a sync every 10 minutes, plus Sync now. Garmin's Personal API is pull only, so an activity can't
  arrive the moment Garmin has it; this shows it about 5 minutes later on average, for about 144 small requests a day.
  Garmin publishes no limit, so a throttled sync pauses for an hour. Rejected: every hour; also syncing when the start
  page opens (can be added later); Strava's webhook as the signal (a wider Strava permission, and tied to its API).
- 2026-12-22, Q5: the copy stored first stays, so neither source deletes the other's rows. It matters when a later
  archive holds activities Garmin already gave. Rejected: Garmin always; the archive always.
- 2026-12-22, Q6: strength training that overlaps a finished session is left out: one workout, one entry. Rejected:
  showing both.
- 2026-12-22, Q7: a small Garmin card in Settings, for the connected account only, so a key that ended is noticed.
  Rejected: CLI and logs only.
- 2026-12-22, Q8: `time_zone` holds the UTC offset at the start (`+01:00`), worked out from Garmin's two starts: right
  wherever the activity was. The field then holds an IANA zone or an offset. Rejected: the owner's zone (wrong abroad);
  null (breaks the export's contract).
- 2026-12-22, Q9: the privacy policy doesn't change: only the owner's own data is involved and the owner is the
  controller. Rejected: a paragraph on Garmin, which would ask every user for consent again.

## Open questions

None.

## Scope changes

- **New section "Garmin"** after Strava: the owner-only connection and why (Garmin's terms), the CLI commands, the sync
  every 10 minutes and its 14 days, only activities after connecting, what is stored, the sport mapping, the
  first-stored rule, strength training during a session, the card, failures, and disconnecting.
- **Strava → Activities in the week**: "from Garmin once task 65 lands" becomes "and from Garmin (see Garmin)"; the
  name is "as written on Strava or Garmin".
- **Strava → Archive import**: an activity already stored from Garmin is left out.
- **Accounts → Export**: `activities` holds the imported and the Garmin activities.
- **Non-functional requirements → Privacy**: the policy doesn't mention Garmin, because only the owner's own account
  can be connected; opening it to others needs a new policy version and Garmin's business programme.

## Plan changes

- **Task 65, Done when**: "API tests cover the sync against a fake Garmin (new, changed, removed and duplicate
  activities, a refused key), and in production a new activity from the owner's watch shows in the week card."
