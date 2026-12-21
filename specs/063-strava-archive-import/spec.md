---
task: 63
status: approved
---

# 63. Import the Strava archive

## Why

The owner wants every past activity (rides, hikes, runs, walks, any sport) in Workouterr: shown in the week card
(task 64) and kept for later analysis. Strava's API is no way to keep them: its API Policy (effective 1 June 2026)
allows a cache of at most 7 days (6.2), forbids keeping Strava Data in any archive or database for later use (5.5) and
forbids analytics on it (5.4). The archive Strava sends on request (Settings → My account → Download or delete your
account) is different: it is the user's own file, not data read through the API, so its activities can be stored and
analysed. Its `activities.csv` lists every activity.

This task imports that file. New activities after the import will come from the owner's Garmin devices through
Garmin's own API (task 65), not from Strava, so nothing here reads Strava's API. The scope's decision is in
`project-scope.md` (Strava → Archive import, decided 2026-12-21); this spec settles what is kept and what goes with it.

## Today

- **No activities are stored.** The scope's Strava → Activities in the week (decided 2026-12-19) planned to read the
  week's activities live from Strava's API, in memory for 5 minutes, never stored. It is not built (task 64), and this
  spec replaces it (see Scope changes).
- **Strava card** (`web/.../features/settings/strava-card/`): shown when the server has Strava configured
  (`GET /api/strava/connection` → `available`), to demo users too, collapsed by default. It connects and disconnects,
  switches auto-upload and shows the last upload.
- **Strava uploads** (`Features/Strava/StravaUpload`): one row per uploaded session, keyed by the session ID, with
  Strava's `ActivityId` once ready. Disconnecting deletes the user's rows, so after a reconnect the activity IDs of
  earlier uploads are gone.
- **Sessions**: a session stores its start in UTC and its device's IANA time zone (`Session.StartedAt`, `TimeZone`).
- **Account deletion** deletes the user's row and the database cascades to every table linked to it;
  `AccountDeletionTests` fails until a new user-linked table is counted there.
- **Export** (`Features/Export/DataExport`): `workouterr-export.json` with `FormatVersion` 1. Its comment says a
  backward-compatible change (an optional field) keeps the version; only one that can't be raises it.
- **Legal texts** (`public/i18n/legal/{en,pl}.json`, version `legalVersion = '2026-12-21'` in
  `features/legal/legal-details.ts`): the policy names the Strava connection's data and the uploads. A newer version
  asks every user for consent again after login (task 61).
- **No file upload** exists in the API or the app yet: this is the first multipart endpoint.
- **The owner's real archive** (checked 2026-12-21): `activities.csv` is 486 KB, 1,159 rows, 104 columns, in Polish.
  The ZIP is 449 MB, almost all GPS files. Several headers repeat (two `Dystans`: km with a decimal comma, then
  metres; two `Czas całkowity`; two `Maksymalne tętno`; two `Względny wysiłek`). `Data aktywności`
  ("19 gru 2026, 09:02:03") is in **UTC**: the same row's weather observation is 09:00 UTC and its sunrise 06:26 UTC.
  Its sports: Jazda, Jazda wirtualna, Trening siłowy, Wędrówka, Bieganie, Jazda na rowerze elektrycznym, Spacer,
  Trening, Pływanie. Workouterr's uploads are in it as Trening siłowy with the routine's name.

## Behaviour

- The Strava card gets an **Activity archive** section, under the auto-upload switch when connected, and shown
  whether a Strava account is connected or not (whenever the card is), except to demo users. It
  holds:
  - one line of help: request the archive on Strava, unzip it, and pick `activities.csv`;
  - an **Import activities.csv** button that opens the file picker (`.csv` only). While the import runs, the button
    shows a spinner and is disabled;
  - once something has been imported, the last import: its date and its counts ("Last import 21 Dec 2026: 1,030
    new, 0 updated, 0 removed"), and a **Delete imported activities** button.
- **Importing** reads the whole file at once. Either every activity in it is stored, or none is and the section says
  why under the button:
  - a file over 5 MB: too large, with the limit;
  - a file that isn't a CSV, or whose header row isn't Strava's in English or Polish: the message says to set Strava
    to English or Polish and request the archive again;
  - a file with no activity rows: empty;
  - a row that can't be read (a missing ID, a date, a number or a duration that doesn't parse, an ID seen twice):
    the row's number, as a spreadsheet counts it (the header is row 1).

  A failed request (no connection, a server error) shows the app's usual error message.
- **What is stored** for each activity: its Strava ID, name, sport (as written in the file, and Strava's sport type
  when the name is known), start (UTC), the time zone of the device that sent the import and the local start worked
  out from them, distance in metres, moving and elapsed time, elevation gain, average and max heart rate, calories and
  the commute flag. Descriptions, private notes, gear, weather, power and file names are never stored. An activity
  whose sport the table doesn't know is still imported, with its raw name.
- **Workouterr's own uploads are left out** and never stored: an activity whose ID one of the user's uploads recorded,
  or a Weight Training activity that starts within 60 seconds of one of the user's finished sessions.
- **A second import** (a newer archive) updates activities it already has by their Strava ID and adds the new ones.
  It deletes the imported activities missing from the file, but only those that start no later than the file's
  newest activity, so an older archive never deletes newer activities. Activities from other sources (Garmin, task
  65) are never touched. There is no confirmation: the counts show what happened.
- **Delete imported activities** asks for confirmation in a dialog that gives the number of activities, then deletes
  every imported activity and the last import.
- Imported activities don't depend on the Strava connection: disconnecting or connecting another Strava account keeps
  them. They go with the account when it is deleted.
- The **data export** carries the imported activities in an `activities` field, each with its source; its format
  version stays 1.
- The **privacy policy** says the activities of an imported archive are stored, which ones, and until when. Its
  version date changes, so every user is asked for consent again after login.
- Logs of an import carry the user ID, the detected language and the counts only.

## Acceptance criteria

- **AC-1** Given the Polish sample `activities.csv`, when it is imported with time zone `Europe/Warsaw`, then every
  activity is stored with its ID, name, raw and mapped sport, UTC start, time zone, local start, distance in metres
  (from the second `Dystans`), moving and elapsed time, elevation gain, heart rates, calories and commute flag, and the
  answer counts them as new. _(API test)_
- **AC-2** Given the English sample, the same as AC-1. _(API test)_
- **AC-3** Given a row whose date is `19 gru 2026, 23:30:00` and time zone `Europe/Warsaw`, then its local start is
  20 Dec 2026, 00:30. _(API test)_
- **AC-4** Given a sport name the table doesn't know, then the activity is stored with the raw name and no sport
  type. _(API test)_
- **AC-5** Given an activity whose ID a `StravaUpload` of the user recorded, or a Weight Training activity starting
  within 60 s of one of the user's finished sessions, then it is not stored; a Weight Training activity 61 s away, or
  another sport at the same start, is. _(API test)_
- **AC-6** Given a first import, when a second file is imported with one activity changed, one new, one missing that
  started before the file's newest activity, and one stored activity newer than the file's newest, then the changed
  one is updated, the new one added, the missing one deleted and the newer one kept, and the answer counts 1 new,
  1 updated, 1 removed. _(API test)_
- **AC-7** Given a file over 5 MB, an unknown header row, a header row with no rows, a row with an unreadable date or
  number, or two rows with the same ID, then the import is refused with `TOO_LARGE`, `UNKNOWN_LANGUAGE`, `EMPTY` or
  `BAD_ROW` (with the row), and nothing stored changes. _(API test)_
- **AC-8** Given a time zone that isn't a known IANA zone, then the import is refused with 400 on `timeZone`.
  _(API test)_
- **AC-9** Given imported activities, `GET /api/activities/strava-archive` answers the last import (time and counts)
  and the number stored; with none, no last import and 0. _(API test)_
- **AC-10** Given imported activities, `DELETE /api/activities/strava-archive` deletes them and the last import, and
  keeps other users' activities. _(API test)_
- **AC-11** Given imported activities, disconnecting Strava keeps them; deleting the account deletes them
  (`AccountDeletionTests` counts the new tables). _(API test)_
- **AC-12** The export's JSON carries the user's imported activities in `activities`, each with its source, and its
  `formatVersion` stays 1. _(API test)_
- **AC-13** Another user's activities are never read, changed or deleted by these endpoints; a demo user gets 403
  from all three. _(API test)_
- **AC-14** The import's log lines carry no activity name, sport or date. _(API test, on the captured log)_
- **AC-15** The section shows the help, the import button and, after an import, the last import's date and counts;
  a refusal shows its translated reason (with the row for `BAD_ROW`); the delete button asks for confirmation with
  the count before deleting; a demo user doesn't see the section. _(web unit test)_
- **AC-16** The sport tables: every mapped key is one of Strava's sport types, and every sport in the owner's archive
  maps in both languages. _(unit test)_
- **AC-17** On an iPad-sized viewport, the owner imports the real archive from the Strava card and sees the count.
  _(manual check: the real file stays on the owner's machine)_
- **AC-18** The privacy policy names the imported activities in English and Polish, and `legalVersion` is the new
  date, so a user who consented before is asked again. _(web unit test, the existing consent tests)_

## Out of scope

- Showing the activities in the week card: task 64.
- New activities after the import: from Garmin, task 65 (its own spec). Zwift and MyWhoosh rides reach it through
  Garmin Connect, set up in those apps.
- Reading Strava's API for activities, live or stored, and Strava webhooks.
- The archive's ZIP, its GPS files, media and other CSVs.
- Archives in languages other than English and Polish.
- Analysis of the activities (charts, totals): later tasks.

## Decisions

All decided with the owner on 2026-12-21.

- **The CSV, not the ZIP**, refused above 5 MB (about 10 times the owner's file). The ZIP is 449 MB of GPS files the
  import would never read; the iPad's Files app unzips it.
- **English and Polish archives**, told apart by the header row; each language has its own date format (month
  names), sport names and decimal separator. Anything else is refused with a message to switch Strava's language.
- **The columns kept** are those listed under Behaviour, as typed columns: what the week needs plus what analysis
  will likely want. Not the whole row as JSON, which would keep data nobody asked for (descriptions, private notes,
  gear). Distance comes from the second `Dystans` / `Distance` column, in metres and not localised.
- **The time zone** is the importing device's IANA zone, one per import and stored on each activity, because the CSV
  gives UTC times and no zone. An activity recorded abroad may land on a neighbouring day; accepted.
- **The local start** is stored with the UTC start and the zone, worked out at import, indexed with the user, so the
  week (task 64) can query a range of local dates like the sessions.
- **Sport** is stored raw and mapped to Strava's `sport_type` key (`Ride`, `VirtualRide`, `WeightTraining`, …)
  through one table per language for every sport type, in an embedded JSON file like `strava-exercise-types.json`.
  An unknown name is imported with no key.
- **Workouterr's own uploads** are left out by the IDs uploads recorded and, because a disconnect deletes those, also
  by a Weight Training activity starting within ±60 s of a finished session (UTC instant). What is left out is not
  stored.
- **A re-import** treats the file as the full truth: it adds and updates by Strava ID and deletes missing imported
  activities up to the file's newest start, with no confirmation, and reports new, updated and removed.
- **All or nothing**: one transaction; a bad file or a bad row refuses the import with a reason code the card
  translates. A Strava file shouldn't have bad rows, and a partial import is harder to explain than a refusal. A file
  with no rows is refused (`EMPTY`), so it can't delete everything.
- **Row numbers** (2026-12-21, from the plan's Q3): `BAD_ROW` names the row as a spreadsheet counts it
  (the header is row 1, a multi-line description is one row), not the file's line.
- **Within the request**: the owner's 1,159 rows take well under a second; no background job.
- **Not tied to the Strava connection**: the archive is history the user owns. Kept until the account is deleted or
  the user deletes the imported activities; no athlete ID is stored (the CSV has none).
- **A source-neutral `activities` table** with `source` (`STRAVA_ARCHIVE` now; `GARMIN` from task 65) and the
  source's ID, in a new `Features/Activities/` folder, so Garmin adds rows without a new table. Which copy wins when
  an activity is both in the archive and in Garmin is task 65's decision.
- **The last import** is its own row per user (time and counts), read by the section's `GET`, not part of
  `GET /api/strava/connection`.
- **Endpoints**: `POST`, `GET` and `DELETE /api/activities/strava-archive`, available whether Strava is connected or
  configured; the UI stays a section of the Strava card. Through the `api-change` skill.
- **No live read and no stored API data from Strava**: the week will read stored activities only (archive and
  Garmin). Strava's API Policy forbids storing what its API returns; the archive is the user's own file.
- **Test samples**: anonymised, trimmed rows (names and IDs replaced), the Polish ones from the owner's archive, the
  English ones from a second archive the owner requests with Strava set to English (hand-built from Strava's English
  format until it arrives). The real file is never committed.
- **The export's field**: `activities`, every source, each with its `source`; `formatVersion` stays 1. The field
  follows the source-neutral table, and `DataExport`'s own rule says an added optional field keeps the version.
- **Demo users**: the section is hidden from them and the three endpoints answer 403. A demo has no archive of its
  own, and refusing uploads from anonymous visitors removes a way to fill the database.
- **Delete verb**: `DELETE /api/activities/strava-archive`, with no body; nothing needs one (the account deletion is
  a `POST` only because it carries a password).
- **Privacy**: the policy's new sentence is in this spec for the owner's approval (Scope changes); the new version
  date asks every user for consent again.

## Open questions

None.

## Scope changes

- **Strava → Activities in the week**: replace the bullets on reading live with: the week card lists the user's
  stored activities of the shown week (imported from the Strava archive; from Garmin once task 65 lands), by their
  local start date, beside the gym sessions. Nothing is read from Strava's API for them, and nothing read from it is
  stored: Strava's API Policy (effective 2026-06-01) allows at most a 7-day cache (6.2), forbids keeping its data in
  any database (5.5) and forbids analytics on it (5.4) (decided 2026-12-21, task 63). The name, sport with an icon,
  distance and moving time bullet stays.
- **Strava → Archive import**: replace "task 63 decides what is kept and what goes with them" with the Decisions
  above, in the scope's style: the CSV only (5 MB), English and Polish, the columns kept, the time zone, own uploads
  left out, re-import, all or nothing, the section shown whenever the card is (not to demo users), kept until
  the account is deleted or the user deletes them, and why the archive may be stored when API data may not.
- **Accounts → Delete account**: the imported activities go with the account (already covered by "everything linked
  to the user"; no change needed).
- **Accounts → Export**: `workouterr-export.json` also carries the imported activities in `activities`, each with its
  source; the format version stays 1.
- **Non-functional requirements → Privacy**: drop "and that the start page reads the account's recent activities from
  Strava (kept in memory for minutes, not stored)"; add "and that the activities of an imported Strava archive are
  stored until the user deletes them or the account".
- **Privacy policy text** (`public/i18n/legal/{en,pl}.json`, a new paragraph under "Strava, only if you connect it",
  whose heading becomes "Strava"; `legalVersion` set to the day the build lands):
  - English: "If you import the archive Strava sends you (its activities.csv file), the app stores each of its
    activities: its Strava ID, name, sport, start time and time zone, distance, moving and elapsed time, elevation
    gain, average and maximum heart rate, calories and whether it was a commute. Descriptions and private notes are
    not stored, and Workouterr's own uploads are left out. They are kept until you delete them in Settings or delete
    your account, and they are part of your data export. The file is read once and not kept."
  - Polish: "Jeśli zaimportujesz archiwum, które wysyła Ci Strava (plik activities.csv), aplikacja zapisuje każdą
    zawartą w nim aktywność: jej identyfikator w Stravie, nazwę, dyscyplinę, czas rozpoczęcia i strefę czasową,
    dystans, czas ruchu i czas całkowity, sumę przewyższeń, średnie i maksymalne tętno, kalorie oraz informację, czy
    była dojazdem. Opisy i prywatne notatki nie są zapisywane, a aktywności wysłane przez Workouterr są pomijane.
    Aktywności są przechowywane, dopóki nie usuniesz ich w Ustawieniach albo nie usuniesz konta, i trafiają do
    eksportu Twoich danych. Plik jest odczytywany jednorazowo i nie jest przechowywany."
  - The "what we store" list gains: "The activities of a Strava archive you import (see Strava)." /
    "Aktywności z zaimportowanego archiwum Stravy (zob. Strava)."

## Plan changes

Applied to `implementation-plan.md` with the build:

- **Task 64**: the week reads stored activities only. Drop "whether the week reads the imported activities only, or
  also the live ones from Strava's API"; its range query uses the activities' indexed local start.
- **Task 65, Garmin activities** (new): new activities from the owner's Garmin devices (Epix 2, Edge 530) through
  Garmin's official Personal API (pull, the owner's own token; the owner checks
  https://connect.garmin.com/app/settings/personalApiToken first), stored in the `activities` table with source
  `GARMIN`. Decide first: the fields and history the API gives, how often it is pulled, where the token is kept,
  which copy wins when an activity is both in the archive and in Garmin, and the privacy text. The next task number
  becomes 66.
