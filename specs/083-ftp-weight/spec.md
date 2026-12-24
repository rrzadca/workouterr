---
task: 83
status: approved
---

# 83. Weight in the FTP form

## Why

W/kg compares an FTP with the body weight on the day of the test. Today it uses the average of the test's week, or of an
earlier week, which can be months old without the page saying so (`project-scope.md`, Body measures, The latest FTP).
Asking for the weight together with the FTP gives each result the right weight, and one form saves both (2026-12-24).

## Today

- **"Add FTP"** asks for the FTP in watts and the date. "Add weight" asks for the weight (20–400 kg, at most 2 decimals)
  and the date. Each saves one entry with its own request.
- **W/kg** is worked out in the API on every request, for the tile and the chart alike: the watts divided by the average
  weight of the test's Monday-to-Sunday week, or of the last week before it that has a weight.
- **The page** gets the last five added entries of each kind (`GET /api/body`). No request gives the weight of a chosen
  date.
- **Deleting** any entry removes that entry only. The confirmation says "82.4 kg, Dec 12."
- **A demo** has four FTP results, 340, 230, 110 and 20 days old, and weights of the last 82 days, three a week. None of
  the four dates has a weighing.
- **The end-to-end test** of the FTP adds results without a weight, and checks that the older one has no W/kg.

## Behaviour

**Adding a result**

- "Add FTP" has a new required field, "Weight (kg)", between the FTP and the date, with the limits and the message of the
  "Add weight" form. A hint under it says that it is that day's weight and is also saved as a weighing.
- Saving adds two ordinary entries with the form's date: the FTP result, and a weighing. The weighing is in the last added
  weights, the week's average and "Changes over time", like any other. Both are saved, or neither.
- When the date's weighing already has the weight in the form, only the FTP result is saved. Of two weighings on the date,
  the one added later is compared.
- With any other weight a new weighing is added, and the old one stays: both count in the week's average.

**The filled-in weight**

- If the form's date has a weighing, its weight is filled in: when the form opens, for today, and after another date is
  picked, for that date. Of two, it is the one added later.
- A date without a weighing empties a filled-in weight.
- A weight the user typed or changed is never replaced or emptied. A field the user emptied counts as untouched, so the next
  date fills it in again.
- A filled-in weight alone isn't a change: Cancel then closes the form without asking.
- The form can be used while the weight is being looked up. If that fails, the field stays empty, with no message.

**W/kg**

- Every W/kg, on the tile and in the chart's box, uses the weight of the result's own date, exactly as entered; of two
  weighings on it, the one added later.
- A date without a weighing has only the watts. No other day's weight counts.
- So results from before this task show only the watts, unless their date happens to have a weighing. The owner deletes
  theirs and adds them again with weights.
- It is still worked out each time: a weighing added to the date later, with "Add weight" too, changes it.

**Deleting**

- Deleting a date's only weighing, when the date has FTP results, deletes all of them too. The confirmation names each
  first. Confirming deletes them all, Cancel nothing. The tile, the lists and both charts follow.
- With another weighing left on the date, only the chosen one goes, with today's confirmation. The W/kg then uses the one
  that is left.
- Deleting an FTP result keeps the weighing, with today's confirmation.

**Everything else**

- An older client can still add a result without a weight: it has only the watts. Its delete of a weighing removes the
  weighing alone, as it gave no warning.
- The export and the privacy policy stay as they are: both already have the weights and the FTP results.
- Each of a new demo's four results has a W/kg: 2.67, 2.80, 2.92 and 3.15. At 1 year, the weight's line in "Changes over
  time" then starts about 11 months back; at 3 months nothing changes.

### Worked example

In the order they were added:

| Added with   | Date         | Weight  | FTP   |
| ------------ | ------------ | ------- | ----- |
| (old result) | Mar 7, 2026  | none    | 250 W |
| "Add weight" | Sep 8, 2026  | 82.5 kg |       |
| "Add FTP"    | Sep 12, 2026 | 82.1 kg | 265 W |

September 12 has 3.23 W/kg (265 / 82.1 = 3.228), and the average of its week is 82.3 kg. March 7 has only 250 W.

"Add weight" then adds 81.9 kg on September 12: the result has 3.24 W/kg (265 / 81.9 = 3.236), and the week's average is
82.2 kg. Deleting the 81.9 kg brings back 3.23, and the result stays. Deleting the 82.1 kg after that, the date's only
weighing now, deletes the 265 W too.

## Acceptance criteria

**W/kg**

- **AC-1** Given a result and a weighing on its date, then the W/kg uses that weight as entered, with its two decimals; a
  value halfway between two hundredths rounds away from zero. _(domain case)_
- **AC-2** Given two weighings on the date, then the one added later is used, also when it is the lighter or the heavier
  one. _(domain case)_
- **AC-3** Given weighings only on other dates, the day before, the day after and the same week among them, then there is no
  W/kg. _(domain case)_
- **AC-4** Given results and weighings, then the overview's latest FTP and the chart's point for that date have the same
  W/kg. After a weighing is added to the date it uses that one; after its delete, the earlier one. Another user's
  weighings never count. _(API test)_

**Adding**

- **AC-5** Given a request with a weight, then the result and the weighing are both stored with its date, and the weighing is
  in the last added weights, the week's average and the chart. _(API test)_
- **AC-6** Given a refused FTP, weight (19.99, 400.01, 82.355) or date, then the answer is 400, naming the field, and neither
  entry is stored. _(API test)_
- **AC-7** Given a date whose weighing added last has the request's weight, then only the result is stored. Given that only
  an earlier weighing of the date has it, or another date's, or another user's, then a weighing is added. _(API test)_
- **AC-8** Given a request without a weight, then the result is stored and no weighing is. _(API test)_
- **AC-9** The contract is only added to: the old requests are still accepted, and an answer without the new fields is still
  valid for the browser's schemas. _(OpenAPI check, web unit test)_

**The form**

- **AC-10** Given the form, then an empty weight or one outside the limits is refused on the field before anything is sent,
  and a valid one is sent in one request with the FTP and the date, with a decimal comma or point. A failed save keeps
  all three fields. _(web unit test)_
- **AC-11** Given a weighing on today's date, or on a date picked later, then its weight is filled in, written in the
  user's language; of two, the one added later. Given a date without one, a filled-in weight is emptied. _(web unit
  test; API test for the date's weight, and that another user's is never given)_
- **AC-12** Given a weight the user typed or changed, then neither another date nor an answer that comes late replaces it.
  Given a typed weight that the user emptied, the next date fills it in again. Given two dates picked quickly, the weight
  is the second one's. _(web unit test)_
- **AC-13** Given only a filled-in weight, then Cancel closes the form without asking; with a typed one it asks first. _(web
  unit test)_
- **AC-20** Given a date's weight that can't be looked up, then the field stays empty with no message, and a typed weight is
  saved. _(web unit test)_

**Deleting**

- **AC-14** Given a date's only weighing and one or two FTP results on it, when the weighing is deleted by a client that
  warned, then all are gone; given another weighing on the date, only the chosen one is. Results of other dates and of
  other users stay. _(API test)_
- **AC-15** Given the same, when an older client deletes the weighing, then the result stays, without a W/kg. _(API test)_
- **AC-16** Given the list of weights, then the confirmation names every FTP that goes too, in the texts under
  Decisions, and none for a weighing that goes alone; Cancel sends nothing. After a confirmed delete the tile, the lists
  and both charts follow. _(web unit test)_
- **AC-17** Given an FTP result deleted, then the weighing of its date stays. _(API test)_

**Demo and the whole flow**

- **AC-18** Given a new demo, in either language, then each of its four results has a weighing on its date and a W/kg, the
  W/kg rise, and each full week of the last twelve still has three weights. _(API test)_
- **AC-19** Given a user who adds an FTP result with a weight, then they see the W/kg on the tile and the chart, and the
  weighing in its list; deleting that weighing warns about the FTP and removes both. In English and the light theme, and
  in Polish and the dark one, on an iPad-sized and a phone-sized viewport. _(end-to-end)_

## Out of scope

- Editing an entry, and a link stored between a result and its weighing: they belong together only by their date.
- Migrating old results, or a hint on them that a weight is missing.
- The weight on the FTP tile, in the chart's box or in the list of results.
- The date field of the other two forms.

## Decisions

From the plan (2026-12-24):

- The weight is a required field of the form and optional in the request, so older clients still work.
- W/kg uses the weight of the result's date, replacing task 78's rule. Nothing is migrated.
- One request saves both entries or neither. No new column, and the export stays as it is.
- Deleting a date's only weighing deletes its FTP too, after a warning. Deleting an FTP keeps the weighing.

Following from it, with no choice left:

- The weight is compared with the date's weighing added last, not with any of them: after 82.0 and then 82.4, entering 82.0
  has to add a weighing, or the W/kg would use 82.4.
- The API makes that comparison, not the form, so it also holds when the date's weight changed on another device.
- The W/kg uses the weight as entered, not rounded to one decimal: the rounding belonged to the average.
- Whether a weighing is its date's only one is decided by the API at the moment of the delete. A confirmation that didn't
  name the FTP never deletes one.

From the owner's answers (2026-12-24):

- Q1: a date without a weighing empties a filled-in weight. Rejected: keeping it (it would store a weight nobody measured
  that day).
- Q2: a failed look-up leaves the field empty, with no message. Rejected: a message (the user can only type the weight
  anyway, and the API still adds no second weighing for the same one).
- Q3: every FTP result of the date goes with its only weighing. Rejected: only the one on the chart (it would bring back a
  result the user had replaced). The confirmation:
  - EN, one: "82.1 kg, Sep 12. The FTP result of that day will be deleted too: 265 W."
  - EN, more: "82.1 kg, Sep 12. The FTP results of that day will be deleted too: 256 W, 265 W."
  - PL, one: "82,1 kg, 12 wrz. Wynik FTP z tego dnia też zostanie usunięty: 265 W."
  - PL, more: "82,1 kg, 12 wrz. Wyniki FTP z tego dnia też zostaną usunięte: 256 W, 265 W."
- Q4: the fields are FTP, weight, date, the order of the other forms, with a hint under the weight. Rejected: the date first;
  no hint.
  - EN: "Your weight that day. Also saved as a weighing."
  - PL: "Twoja waga z tego dnia. Zapisze się też jako ważenie."
- Q5: the demo gets three new weighings, 88.4, 87.2 and 86.1 kg, on the dates of its three older results, and its latest
  result moves from 20 to 19 days ago, which has one (82.6 kg). Rejected: a fourth weighing (a week with four).

## Open questions

None.

## Scope changes

Applied to `project-scope.md` when built.

- **Body measures**, the kinds of entry: "Add FTP" also asks for the weight and saves it as a weighing of the same date, both
  or neither; when it is filled in, and when no second weighing is added.
- **Body measures**, The latest FTP: the W/kg uses the weight of the result's own date, of two the one added later; none
  without a weighing on it. The rule of the week's average and of the earlier week goes.
- **Body measures**, One card: deleting a date's only weighing deletes its FTP results too, after a confirmation that names
  them; deleting an FTP result keeps the weighing.
- **Accounts**, Demo accounts: a weighing on the date of each of the four FTP results.

Feature notes: `api/CLAUDE.md` (Body measures), and the `CLAUDE.md` files of Demo and Measures.
