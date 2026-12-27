---
task: 111
status: done
---

# 111. One-time import of the weights from Garmin Connect

## Why

The owner's weight history is in Garmin Connect, and the app knows only the weights typed into it. Importing it once gives the weight
chart, the week's average and the W/kg of old FTP tests their past. Later weights are still typed in, so this is a command
the owner runs, not a sync (plan, task 111).

## Today

- **Weights** (`body_weights`, `Features/Body/`): a calendar date, kilograms as `numeric(5, 2)` and `AddedAt`. A date can have several.
  Of two on one date the one with the later `AddedAt` counts for the W/kg; the week's average counts both. The page's list shows
  the last five by `AddedAt`. The request accepts 20–400 kg with at most 2 decimals.
- **FTP results** have no link to a weighing but the date. The W/kg is worked out on every read.
- **Garmin** (`Features/Garmin/`): the owner's key is stored encrypted by `garmin connect <email>`. `GarminClient` exchanges it for a
  token and reads the activity list, nothing else. The CLI has `connect` and `disconnect`.
- **Backups**: there are none, by decision (`project-scope.md`, Operations), and no command that makes one is written down.

### What Garmin gives

`GET /weight-service/weight/range/{start}/{end}?includeAll=true`, both dates included, is in Garmin's official Python client, which
describes neither the answer nor a longest range. What follows is from a read-only check with the owner's key on 2026-12-27, which printed
names, types, dates and counts, never a weight.

- **One request holds everything**: asked from 2000-01-01, it answered the whole history, 116 weighings on 113 days, from 2024-04-26 to
  2026-12-20. Two days have several.
- `dailyWeightSummaries`: an entry for each day with a weighing, with `summaryDate`, `latestWeight` and `allWeightMetrics`, the day's
  weighings.
- A weighing: `calendarDate`, `weight` in whole **grams**, written as a decimal (`59720.0`), `timestampGMT` (milliseconds, UTC) and `date` (the
  same moment on the local clock, also as milliseconds, 1 or 2 hours ahead). Every one has all four. `calendarDate` is always the day's `summaryDate`
  and the date of `date`. 40 weights have more than 2 decimals of a kilogram.
- **No ID and no source**: the `samplePk` and `sourceType` that community clients read from Garmin's website API aren't in this one. So the
  import can't tell a weight typed into Garmin, or filled in by it, from one off a scale. The days are irregular (10 in 2024, 43 in 2025, 60 in
  2026), so Garmin doesn't fill in the days without a weighing.

## Behaviour

- `garmin import-weights <email>` reads the weights of the connected account and **changes nothing**. It prints how many dates it would add,
  how many it would replace and how many weights that deletes, how many are the same already, and how many weighings it leaves out.
- `garmin import-weights <email> --apply` does it and prints the same counts.
- **One weight per date**: the last weighing of the day in Garmin, on the local date of the weighing.
- **One decimal**: Garmin's weight is rounded to 0.1 kg, halves away from zero.
- **A date with weights in the app** gets Garmin's instead: every weight of that date goes, not only the last. One that already
  has exactly that one weight, as rounded, is left as it is. A typed 72.35 becomes 72.4 when Garmin has 72.35 too.
- **A date that Garmin doesn't have** keeps its own weights.
- **FTP results stay**. Their W/kg follows from the date's new weight; a result whose date had no weight gets one.
- **A weight outside 20–400 kg** is left out and counted. The day's last weighing inside the limits stands for it; with none, the
  date stays as it was.
- **All or nothing**: when Garmin fails, or any weighing can't be read, nothing changes and the command says so.
- **A second run changes nothing**, unless weights changed in between. Accepted: run again later, it would replace a weight typed since
  on a date Garmin has, and bring back an imported one that was deleted.
- An unknown or demo account, one that isn't connected, and a key Garmin refuses each end the command with the reason and exit code 1. The
  import never changes the connection: the activity sync goes on as before.
- The output and the logs carry counts only: no email, key, date or weight. The log has the user's ID.
- The imported weights then are ordinary ones: on the chart, in the averages, the BMI and the export, and they can be deleted while in the
  list. Nothing is new on screen.

## Acceptance criteria

API tests run the command against `FakeGarmin`.

- **AC-1** Given a date only Garmin has, when the command runs with `--apply`, then the date has that weight. _(API test)_
- **AC-2** Given a date with one weight in the app, and one with two, then each has only Garmin's afterwards. _(API test)_
- **AC-3** Given a date only the app has, then its weights are unchanged. _(API test)_
- **AC-4** Given an FTP result on a replaced date, then it stays, and its W/kg is worked out from Garmin's weight. _(API test)_
- **AC-5** Given several weighings on one day, in any order, then the last by time is stored. _(API test)_
- **AC-6** Given a weighing whose UTC date isn't its local one, then it is stored on the local one. _(API test)_
- **AC-7** Given 72 350 g, then 72.4 kg is stored, and 72 349 g gives 72.3; a typed 72.35 on the first one's date is replaced by 72.4.
  _(API test)_
- **AC-8** Given weighings of 19.94 and 400.05 kg (19.9 and 400.1 rounded), then they are left out and counted; 19.95 and 400.04 are
  stored as 20.0 and 400.0; a day whose last
  weighing is left out gets the one before it, and a day with no other keeps its own weight. _(API test)_
- **AC-9** Given weighings years apart, then one request brings them all; given a request that fails (500, 429, a timeout), nothing changes
  and the exit code is 1. _(API test)_
- **AC-10** Given an answer without the list of days, or a weighing without a date, time or weight, then nothing changes and the exit code is
  1. _(API test)_
- **AC-11** Given a finished import, when it runs again, then the rows are the same, IDs and `AddedAt` too, and the counts say so.
  _(API test)_
- **AC-12** Given no `--apply`, then nothing in the database changes, and the counts are those `--apply` then prints. _(API test)_
- **AC-13** Given an unknown, a demo or an unconnected account, then exit code 1 with the reason, and Garmin isn't asked.
  _(API test)_
- **AC-14** Given a refused key, then exit code 1 with the reason; and after any failure the connection's row is unchanged. _(API test)_
- **AC-15** Given another user with weights on the same dates, then theirs are untouched. _(API test)_
- **AC-16** Given an import of old weights, then the page's last five are still the ones typed since. _(API test)_
- **AC-17** Then neither the output nor the logs contain the email, the key, the token or a weight. _(API test)_
- **AC-18** On the server, after a backup, the owner runs it without and with `--apply` and sees the weights on the Measures page. _(manual:
  needs the real key and history)_

## Out of scope

- A sync, a button, or anything new on screen.
- Body fat, water, muscle and bone mass: they are read past, never stored.
- Marking a weight as Garmin's: the table gets no source column, so an import can't be undone by itself, only from the backup.
- Sending weights to Garmin.

## Decisions

From the plan (2026-12-27): one weight per date, Garmin's; it replaces the app's; a date Garmin doesn't have keeps its own; a CLI command
run once by the owner; no sync and nothing on screen; the FTP results stay; all or nothing.

Found while writing, with no choice left:

- **The limits are checked after rounding**, on the number that would be stored, as the request does.
- **The day's last weighing is found by its time**, not taken from Garmin's `latestWeight`, which would be no help when that
  one is outside the limits. Two at the same moment: the one Garmin lists first, as a weighing has
  no ID.

From the owner's answers (2026-12-27):

- Q1: the check found the unit, the dates and the times as expected, and one request for everything, so the import isn't read in parts and
  "a failure halfway" (plan) is that one request failing or an unreadable weighing. Every weight counts, as Garmin names no source.
- Q2: everything Garmin has. Rejected: from a date given to the command.
- Q3: `garmin import-weights <email>` only counts, `--apply` writes, so forgetting the option does no harm. Rejected: writing at once, with
  `--dry-run` to count.
- Q4: 1 decimal, halves away from zero. Rejected: 2, all that the column and the form hold (recommended).
- Q5: `AddedAt` is the time of the weighing, so the last five in the list stay the ones really added last, and a weight typed later for an
  imported date still wins. Accepted: an imported weight can be deleted in the app only while among the five latest. Rejected: the time of
  the import, which would fill the list with five imported weights.
- Q6: the backup is the owner's rows of `body_weights` only, copied with `psql` to a file on the Mac and deleted once the import looks right.
  Both commands, backup and restore, go into `docs/server-setup.md`, tried on the local stack first. Rejected: a full `pg_dump`, which copies
  every user's data; and the app's data export, which can't be imported back.

- **The owner's run (AC-18) moved to task 112** (2026-12-27): the command was never run on the server; a button takes its place, with
  other rules for the dates that Garmin doesn't have.

## Open questions

None.

## Scope changes

To `project-scope.md`, when built:

- **Garmin**, a new entry: the one-time import of the weights (command, `--apply`, one per date, the last of the day, one decimal, what it replaces, the
  limits, all or nothing).
- **Garmin → Sync**: "no history" becomes "no history of activities".
- **Garmin**, the first paragraph: the key also reads the weights, for that command only.
- **Body measures**: a weight can also come from Garmin's import, one per date, listed by the time of its weighing.

## Plan

A small task: the API only, with no change to its contract or the database's schema.

**Approach.** Three parts, so each can be tested and read alone: the client reads, a pure function picks a weight per date, a service
compares and writes. Everything is read and checked before the transaction starts, so a failure can't leave half an import.

- *Reading*: `GarminClient.ListWeighingsAsync` makes one request, from 2000-01-01 to the latest date on Earth, and gets the days as records with `decimal` weights. System.Text.Json parses the digits straight into a
  `decimal`, so `72350.0` never passes through a `double`. A missing list or field is a `JsonException`, as for activities.
- *Comparing first, then writing*: the service works out which dates are added, replaced and the same. Without `--apply` it stops there, so both
  runs count with the same code.
- *One transaction* under `ActivityWrites.LockAsync`, so two runs at once go one after the other. A weight typed in the app in that second
  isn't held back by the lock; a second run would find it.
- *Not a sync*: it exchanges the key itself and never writes `garmin_connections`. While the syncs are paused by a 429 or need a new key, it
  stops with that reason without asking Garmin.

**Changes** (under `api/`)

- `Features/Garmin/GarminClient.cs`: the request and its records.
- `Features/Garmin/GarminWeights.cs` (new): the pure part: local date, kilograms, limits, the last of the day.
- `Features/Garmin/GarminWeightImport.cs` (new): the service and its result; registered in `GarminServices.cs`.
- `Infrastructure/Cli/GarminCommands.cs`: `import-weights`.
- `Features/Body/BodyWeight.cs`: the comment on `AddedAt` (Q5).
- `tests/…/FakeGarmin.cs`: the weight range, with scripted failures.
- Docs: `Features/Garmin/CLAUDE.md`, `api/CLAUDE.md` (Commands), `docs/server-setup.md` (Garmin: backup, run, check, restore, delete the
  backup), `project-scope.md`.

**Tests**: AC-1 to AC-17 in a new `tests/…/Features/Garmin/GarminWeightImportTests.cs`, in the Garmin collection, each written first and seen
failing. AC-4 and AC-16 read the result through `/api/body`, as the page does. AC-18 by hand.

**Order**: the fake and the client's reading; the pure part; the service without writing (AC-12, AC-13); the writing; the command's output and
logs; the docs, with backup and restore tried on the local stack; then `dotnet build`, `dotnet test`, `dotnet format --verify-no-changes`.

**Deploy and risks**

- The merge deploys the command and changes nothing by itself. Then: backup, a run without `--apply`, one with it, the Measures page.
- Replaced weights are gone but for the backup. The counts of the first run are the moment to stop.
- Garmin documents no answer, so it may change: an unreadable one stops the import. The whole history took one request on 2026-12-27.
- No session screen is touched, so `/ipad-check` isn't due.
