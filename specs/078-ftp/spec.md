---
task: 78
status: approved
---

# 78. FTP on the Measures page

## Why

FTP (functional threshold power) is the power in watts a rider can hold for about an hour. The owner does an FTP test from
time to time and wants to save each result and see the progress on a chart (2026-12-23). The app has no place for it: it
stores a ride's distance and time, never its power.

## Today

- **The Measures page** has two kinds of entry, weights and measures, each with a date. The "Latest" card shows five tiles
  (the week's average weight, then chest, arm, waist and leg) and two buttons, "Add weight" and "Add measures". A tap on a
  tile opens the last five added entries of its kind, each with Delete.
- **"Changes over time"**, under the card, has five lines in one drawing, each as the change in % since its first value in
  the period.
- **The shared chart card** offers 3 months and 1 year on every chart, and every chart opens on 3 months. "All" left all
  of them at task 76. The API still answers it, for old tabs.
- **The API**: `GET /api/body` (the card), `GET /api/body/chart` (the chart), and add and delete for each kind. One table
  per kind. A date is refused when it is in the future everywhere on Earth; the form refuses one after the device's today.
- **The export** has `bodyWeights` and `bodyMeasures`. **A demo** starts with twelve weeks of both, and with
  twelve activities (rides, runs and walks) of the last 27 days.
- **The privacy policy** lists the stored data item by item, the four measures by name. The consent checkbox says "my
  workout data and body measures". Both texts share `legalVersion`, now `2026-12-24`; a later one asks every account again.

## Behaviour

**Adding a result**

- The Latest card has a third button, "Add FTP" ("Dodaj FTP"). It opens a dialog with the FTP in watts and the date, today
  at first.
- The FTP is a whole number from 50 to 600. A hint says to enter the final FTP, not the test's average power.
- Any past date can be picked, no later one. Two results on one date are two entries.

**The tile**

- Once there is a result, the card has a sixth tile, "FTP", with the latest result ("265 W") and its date. The latest is
  the one with the latest date; of two on one date, the one added later.
- Under the watts stands the W/kg (below), when there is one.
- A tap opens the last five added results, each with Delete, which works as for the other kinds.
- Before the first result there is no tile and no FTP chart, only the button.

**The chart**

- Under "Changes over time" stands a second card, "FTP", with one line in watts: a point for each date with a result.
- It opens on 1 year, and can be switched to All. Its period is its own: switching it leaves the other chart alone.
- The axis is in watts and doesn't start at 0, so a rise of 10 W can be seen. It covers at least 40 W, so a rise of 2 W
  doesn't look like a cliff.
- A tap opens the box with the date, the watts and the W/kg. Screen readers get the same in the table.
- One result is a marker. With results, but none in the last year, the card says so and All still shows them.
- If its points can't be loaded, only this card says so and offers "Try again".

**W/kg**

- The FTP divided by the average weight of the test's week, Monday to Sunday, the average as the page shows it (one
  decimal). Rounded to two decimals, halves away from zero.
- A test in a week without a weight takes the average of the last week before it that has one, however long ago. With no
  weight in its week or before, it has only the watts; a later week's weight never counts.
- It is worked out each time, never stored: a weight added or deleted can change it, on the tile and the chart at
  once. A test done before the week's first weighing moves to its own week's average after it.
- The chart's line and axis stay in watts. The list and the export have only the watts.

**Every chart opens on 1 year**

- The volume chart, both distance charts and "Changes over time" open on 1 year, as the FTP chart does. Their switch still
  has 3 months and 1 year, and a pick is still forgotten when the page is left.
- So at first the distance charts have a point and a bar for each month, not each week, and the changes in % are since the
  first value of the year.

**Everything else**

- The export has every result, with its date. Deleting the account deletes them.
- A new demo starts with four results over the past year, rising. The latest is in a week with weights, so it has a W/kg.
- A new demo's activities go back about a year, so its distance charts have a full line at both periods: a ride, a run and a
  walk in each of the eleven full months before the current one, and a ride and a run in every full week of the last 3
  months. The twelve of today stay as they are. Its sessions, weights and measures don't get older.
- After the deploy every account is asked once to accept the new privacy policy, which names FTP.

### Worked example

Seen on December 23, 2026, with these results, in the order they were added:

| Date         | FTP   |
| ------------ | ----- |
| Nov 10, 2025 | 240 W |
| Mar 7, 2026  | 250 W |
| Sep 12, 2026 | 256 W |
| Sep 12, 2026 | 265 W |

The tile says 265 W, Sep 12. 1 year starts on Monday, December 22, 2025, so it has two points: 250 W and 265 W. All has
three, from 240 W. The list has all four entries.

The week of September 7 to 13 has an average weight of 82.4 kg, so the tile says 3.22 W/kg (265 / 82.4 = 3.216). The week
of March 7 has no weight; the last one before it that has, February 23 to March 1, has an average of 83.1 kg, so the box says
3.01 W/kg (250 / 83.1 = 3.008). There is no weight up to the week of November 10, 2025, so that box says 240 W alone.

## Acceptance criteria

**The API**

- **AC-1** Given no results, one, or several added in any order, then the chart has none, one, or a point per date, oldest
  first. _(domain case)_
- **AC-2** Given two results on one date, then the point is the one added later. _(domain case)_
- **AC-3** Given a result, when it is added, then the overview has it as the latest and in the last five added, and the
  chart has its point. _(API test)_
- **AC-4** Given 49, 601, 250.5 or no value, then the answer is 400 and nothing is stored; 50 and 600 are stored. _(API
  test)_
- **AC-5** Given a date in the future everywhere on Earth, then the answer is 400; today and any past date are stored.
  _(API test)_
- **AC-6** Given two results on the latest date, then the latest is the one added later, and after its delete the other.
  _(API test)_
- **AC-7** Given a result on the first day of the 1 year period and one the day before, then only the first is on the
  chart; with All, both. _(API test)_
- **AC-8** Given another user's result, then it is in no answer, and deleting it is a 404 that leaves it stored. _(API
  test)_
- **AC-9** Given results, then the export has them all, oldest first, with the format version still 1; deleting the
  account deletes them. _(API test)_
- **AC-10** Given a new demo, in either language, then it has its four results, within the request's limits, and the latest
  has a W/kg. _(API test)_
- **AC-11** The contract is only added to: an answer without the new fields is still valid for the browser's schemas.
  _(OpenAPI check, web unit test)_

- **AC-22** Given an FTP and its week's average weight, then the W/kg is the worked example's, and one halfway between two
  hundredths rounds away from zero. _(domain case)_
- **AC-23** Given a test in a week without a weight, then its W/kg uses the average of the last earlier week that has one,
  also when that week is before the chart's period; given weights only in later weeks, or none, it has no W/kg. _(domain
  case, API test for the period)_
- **AC-25** Given a weight added to the test's own week, on its Monday or its Sunday, then the W/kg uses that week; deleted,
  the earlier week again. Another user's weights never count. _(API test)_

- **AC-27** Given a demo created on any day of the year, then each of the eleven calendar months before the current one has a
  ride, a run and a walk, and each full Monday-to-Sunday week of the last twelve has a ride and a run. _(API test, over the
  creation days of a leap year and a common one)_
- **AC-28** Given the demo's older activities, then the rules of task 70 still hold: possible values, a name in both
  languages, no overlap with a session or another activity, and a session as the latest entry. _(API test)_

**The page**

- **AC-12** Given results, then the card has the FTP tile with the latest and its date; given none, then no tile and no FTP
  chart, and the button is there. _(web unit test)_
- **AC-13** Given the form, then a value outside the limits, one with a decimal and a future date are refused with a
  message, before anything is sent; a failed save keeps the form and says so. _(web unit test)_
- **AC-14** Given a saved or a deleted result, then the tile, the list and the chart follow; when the last one goes, the
  list closes, and the tile and the chart go. _(web unit test)_
- **AC-15** Given several results, then the chart has one line in watts, and a tapped date's box has its watts,
  its W/kg if there is one, and no change in %; given one, a marker; given none in the period, the sentence. _(web unit test)_
- **AC-16** Given the FTP chart, then it opens on 1 year and offers All; the other charts still offer 3 months and 1 year,
  and open on 1 year too.
  Switching one asks for no other chart's points. _(web unit test)_
- **AC-17** Given results of 250 and 252 W, then the axis covers at least 40 W; it always ends on whole steps, with every
  point inside. _(web unit test)_
- **AC-18** Given a failed load of the FTP chart, then the card above and the other chart still work. _(web unit test)_
- **AC-19** Given the longest usual values, in Polish, then no tile or button of the card is cut or broken, on an iPad in
  landscape and portrait and on a phone. _(end-to-end)_

- **AC-24** Given a latest result with a W/kg, then the tile has it under the watts; without one, the tile has only the
  watts. After a weight is added or deleted, the FTP tile and chart follow. _(web unit test)_

- **AC-26** Given the Progress and Measures pages, when they open, then each chart's 1 year is chosen and its only request
  is for 1 year; 3 months can still be picked. _(web unit test)_

**Whole flow**

- **AC-29** Given a new demo, then both distance charts open on 1 year with a point for at least eleven months, and with 3
  months picked show the weeks; its history lists the older activities too. _(end-to-end)_
- **AC-20** Given a user who adds an FTP result, then they see it on the tile and the chart, and delete it: in English and
  the light theme, and in Polish and the dark one, on an iPad-sized and a phone-sized viewport. _(end-to-end)_
- **AC-21** The privacy policy names FTP in both languages. _(web unit test)_ `legalVersion` is the day of the deploy,
  later than `2026-12-24`. _(manual check before the merge: the day isn't known earlier)_

## Out of scope

- A line or an axis in W/kg, power zones, and an FTP worked out from rides or read from Garmin or Strava.
- Editing a result: it is deleted and added again, as the other kinds are.
- The kind of test (20 minutes, ramp), and a note.
- The box on hover: task 79, which changes the shared chart and so gets this one too.

## Decisions

- 2026-12-23 (the plan): a third kind of entry beside the weight and the measures, in a table of its own, with a date and
  whole watts; added and deleted like them; in the export and the demo.
- 2026-12-23 (from today's rules, no choice needed): the latest result, two on one date, the date limits, the list of five
  and the Monday a period starts on all work as they do for the measures.
- 2026-12-23: the period's edges are proved by an API test, not a domain test as the plan says: the API picks the entries
  of the period, and the domain rule never sees the others.
- 2026-12-23, Q1: a chart of its own on the Measures page, in watts. Rejected: a sixth line in "Changes over time" (in %,
  beside a waist whose rise means the opposite); the Progress page (away from where it is entered).
- 2026-12-23, Q2: 1 year at first, and All, on this chart alone: a few tests a year need longer to make a line. An exception
  to task 76, which took "All" off every chart. Rejected: 3 months, which often has one point or none.
- 2026-12-23, Q3: the axis starts near the lowest result and covers at least 40 W. Rejected: from 0 (a nearly flat line).
- 2026-12-23, Q4: the final FTP is entered, 50–600 W, whole. Rejected: the test's average power, with the app taking 95% or
  75% of it (needs the kind of test).
- 2026-12-23, Q5: six tiles in one row on the iPad, two rows of three in portrait if AC-19 shows they don't fit; on a phone
  the FTP has a row of its own, and the third button wraps. Rejected: the tile and the button on the chart's card.
- 2026-12-23, Q6: before the first result, only the button. Rejected: a dash and an empty chart card.
- 2026-12-23, Q7 (the owner, against the recommendation): W/kg shows beside the watts, from the average weight of the test's
  week. Accepted: a weight added or deleted later changes an old test's W/kg. Rejected: the difference from the test before.
- 2026-12-23, Q8: the privacy policy names the FTP, with the texts under Scope changes, and gets a new `legalVersion`; the
  consent checkbox stays, as a test's result is workout data. Rejected: naming it in both; in neither.
- 2026-12-23, Q9 (the owner, against the recommendation): a test in a week without a weight uses the last weight before it,
  taken as the average of the last week that has one, as the app shows no single weighings. Accepted: it can be months old,
  and the page doesn't say so. Rejected: only the watts.
- 2026-12-23, Q10: W/kg on the tile, under the watts, and in the chart's box, with two decimals. Rejected: one decimal (a
  step of about 8 W); only in the box.
- 2026-12-23, Q11: the owner's is still the only real account, so the new policy needs no email and no wait. If another is
  created before the merge, this is decided again.
- 2026-12-23 (the owner): every chart opens on 1 year in place of 3 months. Built with this task, as the FTP chart opens so
  too.
- 2026-12-23 (the owner): the demo gets older activities, or its distance charts would open with one or two points. Every
  month has each sport, and every week of the last 3 months a ride and a run; before that fewer, to keep the template
  short. Accepted: the demo's older weeks have activities and no gym sessions.

## Open questions

None.

## Scope changes

Applied when built.

**`project-scope.md`**

- **Body measures**: three kinds of entry, with the FTP's limits and what is entered; the sixth tile and the third button;
  the FTP chart, its periods and its axis; the W/kg and its rule.
- **Progress**: "'All' left every chart" gets its one exception; every chart opens on 1 year. **Body measures → Changes
  over time**: the same.
- **Accounts**: the export's `ftpResults` (format version still 1); the demo's four results, and its
  activities of about a year in place of a few weeks.
- **Non-functional requirements → Privacy**: an FTP result is workout data, under the same consent.

**The privacy policy**, "What we keep", a new item after the body measures
(`web/projects/workouterr/public/i18n/legal/{en,pl}.json`), for the owner's approval:

- EN: "Your FTP test results, if you add them: the power in watts, each with its date."
- PL: "Twoje wyniki testów FTP, jeśli je dodasz: moc w watach, każdy z datą."

**`docs/design/README.md`**: the FTP chart joins the list of what isn't in the mockups. Feature notes: `api/CLAUDE.md` (Body
measures, Export), and the `CLAUDE.md` files of Demo, Measures and Charts.
