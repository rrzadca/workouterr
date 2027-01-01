---
task: 127
status: approved
---

# 127. Recordings of earlier activities

## Why

Since tasks 123–126 an activity's details show a map and charts, but only for the few activities stored from Garmin since 2026-12-22. Everything before came
from the Strava archive, which has totals only. Garmin still has the original files of part of them (the plan, Activity recordings, 2027-01-01), so this task
gives those activities their recordings too. The owner starts it from Settings and sees there how far it is (asked for on 2027-01-01).

## Today

- **Two sources, one table.** `activities` holds the archive's rows (`STRAVA_ARCHIVE`, with Strava's ID) and Garmin's (`GARMIN`, with Garmin's ID). An
  activity in both is stored once: two starts within 60 seconds are the same activity. An archive row doesn't know Garmin's ID.
- **The downloads** (`GarminRecordingDownloads`) run after each good sync: three files every 10 minutes, newest first, for `GARMIN` rows only. What is waiting
  is worked out from the tables, so a restart loses nothing. A file that doesn't come is tried five times over about 31 hours.
- **A 429** pauses everything that asks Garmin, the sync included, for an hour.
- **Recordings** (`activity_recordings`) belong to an activity, whatever its source. The endpoint, `hasRecording`, the map and the charts don't look at the
  source either, so they need no change.
- **The Garmin card** in Settings, shown only to the connected account, has the last sync with "Sync now", and under it a "Weights" section with a button. A failed
  import of the weights is a 409 with a reason, which the card puts into words. `GET /api/garmin/connection` answers the card's state, and is read once.
- **The archive import** updates rows in place, by Strava's ID, and deletes those missing from the file. A deleted activity takes its recording along.
- **The CLI** has `garmin connect` and `garmin disconnect`. It is a process of its own: the running API learns from the database what it changed.

### The numbers

Read-only totals from production, 2027-01-01:

| | |
| --- | --- |
| Archive activities | 1,157, from 2014 to 2026 |
| Of those, since April 2024, where Garmin's list begins | 454, lasting 890 hours (the longest: 10) |
| Among the 454 | 80 strength trainings, 44 virtual rides or runs |
| Recordings stored now | 5, with 17,764 samples in 368 KB: about 21 bytes a sample |
| Downloads that failed so far | none |
| Free disk | 14 GB of 19 GB |

- **Disk**: 890 hours at one sample a second are at most about 70 MB. Space is no concern.
- **Time**: 454 files at three every 10 minutes take a little over a day.
- **Not known**: how many of the 454 Garmin really has. On 2026-12-22 one ride was compared, and its start was the same to the second. Nobody has compared the rest.

## Behaviour

**Starting it in Settings**

- The Garmin card gets a section, "Maps and charts of earlier activities", with one line of explanation and a "Get from Garmin" button. It shows only when the account has
  activities from the Strava archive, and not while the key must be replaced.
- The button reads Garmin's whole activity list, finds the archive activities that Garmin has too, and remembers Garmin's ID for each. It takes seconds and downloads no
  file. There is no question first, as nothing stored is replaced.
- The API then downloads the files in the background, in the rounds it already has. The page can be closed.
- It can be pressed again once everything is done, for instance after a newer archive. It adds what is new and never asks again for a recording that is stored. A file that was given
  up stays given up.

**The progress**

- In place of the button, the section shows a bar and "128 of 431 activities have their map and charts." 431 is the number Garmin has, not every archive activity: most of those have
  no file in Garmin, so a count against all of them would never be full.
- Under it: "Garmin has 431 of your 1,157 activities from the Strava archive."
- It is the same after the page is opened again, or on another device. While it is on screen and something waits, it is read again every minute; not in a tab in the background.
- While Garmin has throttled the earlier files, it says when they go on.
- At the end the bar goes, the button is back, and the count stays. Files that were given up are named: "Garmin has no usable file for 3 of them."
- When Garmin has none of the activities, it says so.
- When it can't start, the section says why, like the weights' import: the key was refused, Garmin asked for a pause, can't be reached, or its answer can't be read. Nothing was changed then.

**Starting it on the server**

- `garmin earlier-recordings <email>` does the same as the button and prints the counts: how many archive activities Garmin has, how many of them already have a recording, how many now
  wait, and how many Garmin doesn't have.
- With `--dry-run` it prints the same counts and stores nothing. Only the command has this.

**Matching**

- An archive activity and one of Garmin's match when they start within 60 seconds of each other, the rule the app already has. The sport, name and distance don't count.
- One of Garmin's activities goes to one archive activity at most, and the other way round. With more than one candidate the closest start wins, then the
  closest elapsed time.
- One of Garmin's activities that is already stored by itself isn't a candidate.
- Strength trainings in the archive count too: theirs is a heart rate chart.
- An entry of Garmin's list without an ID or a readable start is passed over, and counted.

**Downloading**

- The new Garmin activities always come first. The earlier ones use what is left of a round's three files, newest first (Q2).
- Everything else is as in task 123: one file at a time, the same limits on size, the same tries, and no failure that touches a sync or an activity.
- **After a 429** on an earlier activity's file, the syncs pause for an hour, as today, and the earlier files for 24 hours (Q3). That activity hasn't used up a try.
- A stop of the server, a deploy, a pause or a key that must be replaced only delays the rest. It goes on by itself.

**Afterwards**

- The details of such an activity show its map and charts. It stays an archive activity: same name, values, source line and "View on Strava" link. A virtual ride has no
  map, as today.
- **A later archive import** keeps the recording and the match of every activity that stays. One it deletes loses both.
- **Deleting** the imported activities, or the account, deletes their recordings and matches too.
- `garmin disconnect` keeps the recordings. With `--delete-activities` it also deletes the archive activities' recordings and matches, as they came from Garmin;
  the activities themselves stay (Q4).
- **The export** doesn't change: no recordings, and no Garmin ID on an archive activity.
- **Logs, the command's output and the card's progress** hold counts and kinds of failure: no ID, name, date, position or email.

**When the command can't run**, it says why, changes nothing and exits with 1: no such account or a demo's, no Garmin connection, a key that must be replaced, a
pause after throttling, or Garmin not answering. A refused key or a 429 met by the command or the button is remembered on the connection, as a sync does.

## Acceptance criteria

API tests run against `FakeGarmin` on a fake clock, with made-up files.

**Matching**

- **AC-1** Given an archive activity that starts 60 seconds from one of Garmin's, when the command and a round have run, then it has that file's recording; at 61
  seconds it has none, and no file is asked for. _(API test)_
- **AC-2** Given two of Garmin's within 60 seconds of an archive activity, then the closest start is taken; given equal distances, the closest elapsed time. _(unit test)_
- **AC-3** Given two archive activities and one of Garmin's, then only the closest gets it; given two and two, then each gets its own. _(unit test)_
- **AC-4** Given one of Garmin's activities that is stored by itself, then no archive activity gets its recording. _(API test)_
- **AC-5** Given more activities in Garmin than one page, then those on every page are matched; given an entry without an ID or start, then the others still are. _(API test)_

**The command**

- **AC-6** Then it prints the right counts, and neither its output nor the logs hold an ID, a name, a date, the email or the key. _(API test)_
- **AC-7** Given `--dry-run`, then the counts are the same, nothing is stored and later rounds ask for no earlier file. _(API test)_
- **AC-8** Given it is run twice, then nothing is matched twice and no stored recording is asked for again; given an archive activity added between, then that one is matched. _(API test)_
- **AC-9** Given an unknown or demo account, no connection, a key to be replaced, a pause, or Garmin answering 500, then it exits with 1 and the reason, and no match is stored. _(API test)_
- **AC-10** Given Garmin answers the command 429, then the connection is paused for an hour; given it refuses the key, then the connection needs a new one. _(API test)_

**Downloading**

- **AC-11** Given two new Garmin activities and three earlier ones waiting, then the first round takes the two new and the newest earlier one, and the next round the other two. _(API test)_
- **AC-12** Given a run stopped halfway (a new instance of the API), then the rest is downloaded, and nothing twice. _(API test)_
- **AC-13** Given a 429 on an earlier file, then Garmin gets no request for an hour; after it, syncs and new activities' files go on, and no earlier file is asked for until 24
  hours have passed. _(API test)_
- **AC-14** Given a missing or broken file of an earlier activity, then it is tried and given up as in task 123, and the others get theirs. _(API test)_

**Afterwards**

- **AC-15** Given an archive activity with its recording, then the list and the details say so, the recording's endpoint answers it, and the source and `stravaActivityId` are as before. _(API test)_
- **AC-16** Given a later import with that activity, renamed, then its name changes, its recording stays and no file is asked for; given one without it, then the recording and the
  match are gone. _(API test)_
- **AC-17** Given `disconnect`, then the recordings stay; given `--delete-activities`, then the archive activities stay and their recordings and matches are gone. _(API test)_
- **AC-18** Given the account is deleted, then so are its matches. _(API test, `AccountDeletionTests`)_
- **AC-19** The OpenAPI document and the generated client only gain things. _(contract checks)_
- **AC-20** In production: the counts of `--dry-run` look right; the button starts it and the card's count grows; at the end the stored and given-up files add up; a ride from 2025 shows its map and charts, and its track
  and heart rate agree with Garmin Connect; new activities kept arriving meanwhile. _(manual: needs the real key and files)_

**In Settings**

- **AC-21** Given a connected account with archive activities, when the start is asked for, then the answer has the counts and the next round downloads; given it is asked for twice at once,
  then nothing is matched twice. _(API test)_
- **AC-22** Given some recordings stored, some waiting and one given up, then the card's state has each count, the number of archive activities and, after a 429, when the earlier files go on;
  given no archive activities, then it has none of it. _(API test)_
- **AC-23** Given a refused key, a pause, a 500 or an unreadable answer, then the start is a 409 with that reason and no match is stored; without a connection, a demo included, 404; without a login, 401.
  _(API test)_
- **AC-24** Given an account without archive activities, or a key to be replaced, then the section isn't there; given nothing was started, then the button is there without a count. _(web unit test)_
- **AC-25** Given something waits, then there are a bar, the count and no button, and the count is read again each minute while the page is visible; given nothing waits, the page is hidden or
  the card is left, then it isn't. _(web unit test, fake timers)_
- **AC-26** Given the end, then the button is back with the final count and the files given up; given a pause, when it goes on; given a failed start, its reason; given nothing found, that. _(web unit test)_
- **AC-27** Given an answer without the new field, from an older API, then the card looks as it does today. _(web unit test)_
- **AC-28** Given the button is pressed, then the progress replaces it and is there after a reload, in both languages and themes, on an iPad and a phone, with nothing scrolling sideways. A screen
  reader gets the bar's name and value. _(end-to-end with the API's answers faked, as no Garmin is there; pictures looked at)_

## Out of scope

- The archive activities Garmin doesn't have, 703 of them from before April 2024: their files are in Strava's whole archive (449 MB), a task of its own. "View on Strava" shows them.
- Activities Garmin has and the app doesn't. The command doesn't add any: history comes from the archive.
- Correcting an archive activity's values from Garmin.
- A button that stops or pauses it, a list of what was found, a notification at the end, and another source line in the details.
- Matching by itself after each archive import: the owner presses the button again.

## Decisions

From the plan (2027-01-01): matched by start, within 60 seconds; started by the owner with a CLI command.

Worked out while reading (confirmed by the owner, 2027-01-01):

- **The command only matches; the API downloads.** The plan worried about hundreds of downloads being slow, resumable and out of the sync's way. The existing rounds are all of that
  already. Rejected: a command that downloads by itself, which would run for hours over SSH, and as a second process would not take turns with the API's own downloads.
- **How far back**: all Garmin has, back to April 2024 by the check of 2026-12-22. The command asks from the first archive activity on, so it finds older ones should Garmin have them.
- **Older activities** are left out, as recommended in the plan.
- **The activity stays the archive's.** Only Garmin's ID is remembered beside it. Turning it into a Garmin activity would take its Strava link away, and the next import would skip it.

The owner's answers, 2027-01-01, Q1 to Q4 as recommended:

- **Q1**: `--dry-run` shows the counts first, as only one ride has been compared so far. Rejected: no option.
- **Q2**: within the three files every 10 minutes there are now, a little over a day for 454. Rejected: one a round (over three days); more, such as ten (a higher risk of a 429).
- **Q3**: after a 429 on an earlier file the syncs pause for an hour and the earlier files for 24, so new activities are at most an hour late, once a day. Rejected: an hour for everything,
  which could repeat every hour for days.
- **Q4**: `disconnect --delete-activities` deletes these recordings too, and keeps the archive activities. Rejected: keeping positions from Garmin without saying so.
- **Added by the owner**: a button in Settings starts it, and the progress shows there.

Worked out for the button (confirmed by the owner, 2027-01-01):

- **The command stays beside the button**, as the `--dry-run` of Q1 belongs to it. Both use the same code, so they can't differ.
- **The count is against the activities Garmin has**, with the number of all archive activities beside it, so that it can reach its end.
- **The progress is counted from the stored rows**, not kept as a number of its own: it is right after a restart, and the same whichever way it was started.
- **Read again every minute**: a round changes it at most every 10 minutes, so more often shows nothing new. Rejected: pushing it from the server, a connection of its own for a number that
  changes this rarely.
- **The button is hidden while something waits**: pressing it would change nothing.

## Open questions

None.

## Scope changes

To apply to `project-scope.md` when built:

- **Garmin → Recording**: "those from the Strava archive don't" becomes: those Garmin has too get theirs once the owner starts it, in Settings or with `garmin earlier-recordings`. With it: the matching, new activities first,
  the 24 hours after throttling, and what `--delete-activities` deletes.
- **Garmin → Sync**: "no history of activities" stays, with the note that earlier activities get recordings only.
- **Garmin → Garmin card**: the new section, its button, the count and what it counts, and the reasons it can't start.
- **Strava → Archive import**: a second import keeps the recordings of the activities that stay; a deleted activity loses its own.
- **Strava → Activities in the history**: "An activity with a recording (Garmin)" also covers an archive activity that got one.
- **Accounts → Export**: the left-out recordings include those of archive activities.

Outside the scope file: `docs/server-setup.md` (Garmin) gets the command and a count of what still waits; `api/CLAUDE.md` gets the command; `docs/design/README.md` the bar, which no mockup has.
