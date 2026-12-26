---
task: 100
status: approved
---

# 100. Activities on foot come with their number of steps

## Why

A walk or a hike is often thought of in steps, and both sources count them, but the app drops the number. The history's card
should show it beside the distance and the times.

## Today

- **The archive import** reads 14 columns of `activities.csv`: 12 a file must have, and two that may be missing (the bike and
  the tags). The steps' column isn't read. A cell that isn't a number refuses the whole file.
- **Garmin's sync** reads the fields it stores from Garmin's activity list, every 10 minutes, for the last 14 days. The steps
  aren't among them. An answer that can't be read fails the whole sync, and nothing stored changes.
- **The table** `activities` has no column for steps.
- **The API**: `GET /api/activities/{id}` (the card), `GET /api/activities` (the week and the history's rows) and the export
  each have their own response type.
- **The card** shows distance, moving time, elapsed time, elevation gain, two heart rates and calories, without those that are
  missing or 0.
- **The privacy policy** lists, value by value, what is stored of an imported activity.
- **The demo** has 23 runs and 15 walks, with every value the card shows.

### What the owner's archive says

Checked on 2026-12-26 in the Polish `activities.csv` of 2026-12-21 (1159 activities). The column is "Całkowita liczba kroków";
the English sample, built by hand, calls it "Total Steps".

| Archive type      | Activities | With steps | Median steps | Median metres per step |
| ----------------- | ---------: | ---------: | -----------: | ---------------------: |
| Wędrówka (hike)   |         79 |         33 |       17,568 |                   0.67 |
| Bieganie (run)    |         60 |         57 |        8,184 |                   0.97 |
| Spacer (walk)     |         21 |         21 |        8,438 |                   0.84 |
| every other sport |        999 |          0 |            – |                      – |

- **Steps, not strides**: a stride (two steps) would be about 1.7 m on a walk.
- **Written** as whole numbers with `.0`. No cell holds 0 or a fraction: without steps it is empty.
- **The 49 without steps** are mostly GPX files without a step count: 46 hikes up to 2024, and three runs.

### What Garmin says

Checked on 2026-12-26 with the owner's key, over every activity Garmin's list has. The field is `steps`, a whole number.

| Garmin type         | Activities | With steps | Median steps | Median metres per step |
| ------------------- | ---------: | ---------: | -----------: | ---------------------: |
| `strength_training` |         76 |         76 |           18 |                      – |
| `running`           |         54 |         54 |        8,258 |                   0.97 |
| `hiking`            |         34 |         34 |       17,409 |                   0.69 |
| `walking`           |         21 |         21 |        8,548 |                   0.84 |
| rides and swimming  |        251 |          0 |            – |                      – |

- **The same number as Strava's**: all 108 activities with steps in both sources have exactly equal steps.
- **Strength training has steps too**, a handful each, so the sport must decide what is kept (Decisions, Q2).

## Behaviour

- The card of a walk, a hike or a run shows its steps, "Steps 8438" ("Kroki 8438"), after the elapsed time and written like
  the card's other numbers.
- Without steps the card has no such line, as with any other missing value.
- An activity of any other sport never has steps, even when the source gives some.
- A new activity from Garmin has its steps from its first sync. If Garmin changes the number, or the sport, the next sync
  follows.
- The Garmin activities already stored get their steps from the first sync after the deploy if they are from the last 14 days.
  Garmin was connected on 2026-12-22 at the earliest, so **a deploy by 2027-01-04 fills them all**. A later one leaves the
  oldest without.
- The owner imports the archive once more: 111 activities get their steps and count as updated; none is added or removed.
- An activity in both sources keeps the copy stored first, and never takes the other's steps.
- A missing or odd number of steps leaves only the steps out. The import and the sync go on.
- The export has the steps of every activity that has them.

## Acceptance criteria

- **AC-1** Given a Polish and an English archive with steps on a walk, a hike and a run, then each has its number.
  _(unit test)_
- **AC-2** Given an archive without the column, or a row that ends before it, then it is imported and has no steps.
  _(unit test)_
- **AC-3** Given a steps cell that is empty, 0, negative, a fraction, too large or not a number, then the activity is imported
  without steps, and the rest of the file as usual. _(unit test)_
- **AC-4** Given steps on a ride, a gym training or a sport the app doesn't know, from either source, then none are stored.
  _(unit test)_
- **AC-5** Given activities stored before this task, when the same archive is imported again, then those with steps get them and
  count as updated, and nothing is added or removed; a third import counts nothing. _(API test)_
- **AC-6** Given a stored activity with steps, when an archive without them for it is imported, then its steps go.
  _(API test)_
- **AC-7** Given a Garmin walk with steps, when it syncs, then they are stored; when Garmin changes the number, the next sync
  updates it; when the walk becomes a ride, they go. _(API test)_
- **AC-8** Given a Garmin walk stored without steps in the last 14 days, when it syncs, then it gets them. _(API test)_
- **AC-9** Given a Garmin activity whose steps are missing, null, 0, negative, a fraction, too large or a text, then it is stored
  without steps, and the sync succeeds. _(API test)_
- **AC-10** Given an activity stored from one source, when the other brings the same one with steps, then the stored copy
  doesn't change. _(API test, in both directions)_
- **AC-11** Given activities with and without steps, then the details and the export have the number, or null. _(API test)_
- **AC-12** Given an activity with steps, then its card shows them after the elapsed time, in English and in Polish; with null, 0
  or no such field in the answer, the card has no line for them. _(web unit test)_
- **AC-13** The contract's diff has only additions, and the new field is optional. _(contract checks)_
- **AC-14** Every walk and run of the demo has steps, and its card shows them. _(API test on the template)_
- **AC-15** The privacy policy names the steps in both languages. _(web unit test)_
- **AC-16** After the deploy, a new walk from the owner's watch shows the same steps as Garmin Connect. _(manual check: needs
  the real watch and account)_
- **AC-17** After the deploy and the import, 33 hikes, 57 runs and 21 walks of the archive have steps. _(manual check: needs the
  owner's real data)_

## Out of scope

- Steps of a day, a week or a year, and steps on a chart or on the start page's "This year" card.
- Working steps out from the distance or the cadence for an activity without them.
- Taking a missing value from the other source's copy.
- Gym trainings stored twice (task 101).

## Decisions

- 2026-12-26, Q1: Garmin's list gives the steps, in the field `steps`, equal to Strava's, so the task goes on as written. The
  spec was approved on that assumption, and the check with the owner's key confirmed it the same day.
- 2026-12-26, Q2: walks, hikes and runs keep their steps, also trail and virtual runs: exactly the sports of the Progress page's
  chart on foot, so one list in the code can serve both. Rejected: snowshoeing too (on no chart, and none in the owner's
  archive); whatever the source gives (a ride or a gym training could show steps).
- 2026-12-26, Q3: only the activity's card shows the steps. Rejected: the history's rows too, where a fourth value would wrap on
  a phone.
- 2026-12-26, Q4: the privacy policy names the steps, as it lists every stored value of an imported activity. `legalVersion`
  takes the day of the deploy, but not 2026-12-26, which is already used. The owner's is the only real account, so the new policy
  needs no email and no wait. Rejected: leaving the policy as it is.
- 2026-12-26, Q5: the demo's walks and runs get steps, about one per 0.8 m of a walk and per 1 m of a run. Rejected: a demo that
  never shows the value.
- 2026-12-26, Q6: a missing column or an odd value leaves out only the steps, in both sources. The other numbers stay strict: a
  bad cell still refuses the file. Rejected: the same strictness for steps, where one odd value would stop every sync.

## Open questions

None.

## Scope changes

Applied when built, in `project-scope.md`:

- **Strava → Archive import**, Kept per activity: the number of steps of a walk, a hike or a run, when the file has it; a file
  without the column is imported all the same, and an odd value only leaves the steps out.
- **Strava → Activities in the history**: the card also shows the steps of an activity on foot.
- **Garmin → Kept per activity**: the steps, for the same sports and with the same rule for an odd value.

Also: the feature notes of `Activities`, `Garmin` and `Demo`, `docs/design/README.md` if it lists the card's values, and the
privacy policy (Q4), in the sentence on the imported archive: "… calories, the number of steps and whether it was a commute"
("… kalorie, liczbę kroków oraz informację, czy była dojazdem").
