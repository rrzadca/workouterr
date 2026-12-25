---
task: 88
status: approved
---

# 88. FTP first, BMI, body details in Settings

## Why

The "Latest" card gives most of its room to chest, arm, waist and leg, which say more as lines on "Changes over time" than
as single numbers. The owner wants three numbers there: FTP, weight and BMI (2026-12-25). BMI needs the height, which the app
doesn't store. Settings gets it, together with gender and age.

## Today

- **The "Latest" card** (`/measures`): the week's average weight, the last chest, arm, waist and leg, and, once there is a
  result, the latest FTP. One row on the iPad, two rows of three when it is upright with an FTP, up to four rows on a phone.
  The buttons are "Add weight", "Add measures", "Add FTP".
- **Lists**: a tap on a tile opens the last five added entries of its kind, each with Delete. The four measure tiles are the
  only way to the measures' list, so the only way to delete a mistyped entry.
- **`GET /api/body`** answers the week's weight, the last measures, the latest FTP and the three lists. It has no BMI.
- **Settings**: the first card, "Preferences", has the display name, email, language and rest-timer sound. The API stores
  them on the user's row. In `PATCH /api/settings` a field that is missing or null stays as it is, so null can't clear one.
- **The export** holds the settings in the same type that `GET /api/settings` answers with.
- **The privacy policy** lists the stored data item by item, without height, gender or age. The consent checkbox says "my
  workout data and body measures". `legalVersion` is `2026-12-24`; a later one asks every account again. The terms ask for
  an age of 16 or over.
- **A demo** has weights, measures and FTP results, and none of the three details.

## Behaviour

**The "Latest" card**

- Three tiles, in this order: FTP, weight, BMI. Chest, arm, waist and leg have no tile, and the sentence "No measures yet"
  leaves the card. Their values are on "Changes over time" only.
- Without an FTP result there is no FTP tile, as today: the weight is first, then BMI. Without any weight, today's sentence
  about it stays, in a row of its own.
- The tiles of a row are equally wide. On the iPad, both ways up, they share one row. On a phone the FTP has the first row,
  and weight and BMI share the next (Q9).
- The buttons follow the tiles: "Add FTP", "Add weight", "Add measures" (Q8).
- A tap on the FTP or the weight opens its list, as today.

**BMI**

- The weight in kilograms divided by the square of the height in metres. The weight is the one on the weight's tile: the
  week's average, with its one decimal. The result has one decimal, halves away from zero (Q4).
- The tile shows the number, without a unit, a short description under it (Q5), and the week of its weight, as on the
  weight's tile. The description follows the WHO's ranges for adults, read from the number on the tile, so the two always
  agree:

  | BMI          | English       | Polish          |
  | ------------ | ------------- | --------------- |
  | below 18.5   | Underweight   | Niedowaga       |
  | 18.5 to 24.9 | Normal weight | Waga prawidłowa |
  | 25.0 to 29.9 | Overweight    | Nadwaga         |
  | 30.0 or more | Obesity       | Otyłość         |

- The description has the same neutral colour for every range: no green or red.
- The API works it out each time. Another weight, a deleted one or another height shows the next time the page loads its data.
- With a BMI, the tile does nothing on a tap (Q6).
- Without a height, the tile shows a dash and "Add your height", and a tap opens Settings. With a height but no weight, it
  shows a dash and "Add a weight first", with nothing to tap (Q6).

**Deleting a mistyped measures entry**

- "Changes over time" gets a button, "Last added measures", once there is a measures entry. It opens the same list as the
  tiles did, with the same Delete and confirmation (Q7).
- The button is there also when the chart's points can't be loaded or the period is empty.
- When the list closes, the focus goes back to the button, or to "Add measures" once no entry is left.

**Settings**

- A new card, "Body details" ("Dane o ciele"), directly under "Preferences": height in cm, gender, and year of birth, with
  one Save button. Demo accounts have it too.
- Each field can be left empty, and cleared later by saving it empty (Q3).
- The height is 100–250 cm with at most one decimal, typed with a comma or a point. The year of birth is from 1900 to the
  current year minus 16, the age the terms ask for (Q1, Q3).
- Gender is "Woman", "Man" or "Not given", which is the choice at first (Q2).
- A line in the card says that the height is used for BMI, and that nothing uses the other two yet (Q2).
- A wrong value shows an error on its field and nothing is saved. A failed save keeps what was typed and says why.

**Privacy and the rest**

- The privacy policy names the three details, so every account is asked to accept it once after the deploy (Q10).
- The export has the three details with the settings. BMI isn't in it, as it isn't stored. Deleting the account deletes them.
- A new demo has a height, a gender and a year of birth, so its card shows all three tiles with values (Q11).
- An older client still gets everything it got, the last measures too, and its changes to the settings never touch the three
  details.

### Worked example

| Week's average | Height   | Worked out                | BMI  | Description   |
| -------------- | -------- | ------------------------- | ---- | ------------- |
| 82.3 kg        | 180 cm   | 82.3 / 1.8² = 25.401…     | 25.4 | Overweight    |
| 82.3 kg        | 178.5 cm | 82.3 / 1.785² = 25.829…   | 25.8 | Overweight    |
| 82.6 kg        | 200 cm   | 82.6 / 2² = 20.65, a half | 20.7 | Normal weight |
| 99.8 kg        | 200 cm   | 99.8 / 2² = 24.95, a half | 25.0 | Overweight    |
| 82.3 kg        | none     |                           | none | none          |

## Acceptance criteria

**BMI**

- **AC-1** Given a weight and a height, then the BMI is as in the worked example: one decimal, a half away from zero, and a
  height with a decimal is used exactly. _(domain case)_
- **AC-2** Given no height, or no weight, then there is no BMI and no description. _(domain case)_
- **AC-27** Given a BMI of 18.4, 18.5, 24.9, 25.0, 29.9 or 30.0, then its range is the one in the table. One of 24.95 before
  rounding is 25.0, so Overweight. _(domain case)_
- **AC-3** Given several weights in the week, then the overview's BMI uses the average it answers for the weight. Given none
  this week, it uses the last week that has one. _(API test)_
- **AC-4** Given an overview with a BMI, when a weight is added or deleted, or the height is changed or cleared, then the next
  overview follows. Another user's weight or height never counts. _(API test)_

**The three details in the API**

- **AC-5** Given valid details, when they are saved, then the settings answer them, and a later request does too. Each can
  be saved alone, and the others stay. _(API test)_
- **AC-6** Given a height of 99.9, 250.1 or 178.55, a year of 1899 or of the current year minus 15, or an unknown gender,
  then the answer is 400, naming the field where the value has the right type, and nothing is stored. 100, 250, 178.5, 1900
  and the current year minus 16 are accepted. _(API test)_
- **AC-7** Given stored details, when one is cleared, then it is gone and the other two stay. _(API test)_
- **AC-8** Given stored details, when an older client changes its own settings without knowing them, then all three stay.
  _(API test)_
- **AC-9** Given two users, then neither sees or changes the other's details. _(API test)_
- **AC-10** Given an account with details, then its export has them; one without has none. After the account is deleted
  nothing of them is left. _(API test)_
- **AC-11** Given details saved or refused, then no log line holds any of the values. _(API test)_
- **AC-12** The contract is only added to: the overview still answers the last measures, and an answer without the new fields
  is still valid for the browser's schemas. _(OpenAPI check, web unit test)_

**The card**

- **AC-13** Given an FTP, a weight and a height, then the tiles are FTP, weight, BMI, in that order. Without an FTP they are
  weight, BMI. No measure has a tile, with or without entries. _(web unit test)_
- **AC-14** Given no height, then the BMI tile has a dash and its hint, and a tap opens Settings. Given a height and no
  weight, it has the other hint and nothing to tap. Given neither, the hint is the height's. _(web unit test)_
- **AC-15** Given a BMI, then the tile shows it with one decimal in the user's language ("25.4", "25,4"; "25.0" keeps its
  zero), the description of its range in that language, and its weight's week, and isn't a button. Each of the four ranges
  has its text. _(web unit test)_
- **AC-16** The Add buttons are in the order FTP, weight, measures. _(web unit test)_
- **AC-17** Given an iPad in either orientation, then the tiles share one row; on a phone they stand as under Behaviour. The
  tiles of a row are equally wide, and no value or button is cut, with and without an FTP. _(end-to-end)_

**The measures' list**

- **AC-18** Given a measures entry, then "Changes over time" has the button, also when the chart failed to load or its period
  is empty; without an entry it hasn't. _(web unit test)_
- **AC-19** Given the list opened from the button, when an entry is deleted, then the list and the chart follow. When the
  list closes, the focus is on the button, or on "Add measures" when no entry is left. _(web unit test, end-to-end)_

**Settings**

- **AC-20** Given the card, then it shows the stored details, and empty fields where there are none. A valid change is sent on
  Save; a value outside the limits shows its error and sends nothing. _(web unit test)_
- **AC-21** Given a stored detail, when its field is emptied (or "Not given" is picked) and saved, then it is cleared. _(web
  unit test)_
- **AC-22** Given a save that fails, then the typed values stay and the card says why. _(web unit test)_
- **AC-23** Given a demo account, then it has the card, and its save works. _(web unit test, API test)_

**Privacy, demo and the whole flow**

- **AC-24** The privacy policy names the three details in both languages. _(web unit test)_ `legalVersion` is the day of the
  deploy, later than `2026-12-24`. _(manual check: the date is known only then)_
- **AC-25** Given a new demo, created on any day of the week, then it has the three details and a BMI. _(API test)_
- **AC-26** Given a user with a weight and no height, when they tap the BMI tile, save a height in Settings and go back, then
  they see their BMI. In English and the light theme, and in Polish and the dark one, on an iPad-sized and a phone-sized
  viewport. _(end-to-end)_

## Out of scope

- Ranges by age or gender: the WHO's adult ones apply to everyone, though it uses others below 19.
- BMI over time, in the export, or on a chart.
- Any use of gender and age: task 91 decides whether its training load uses them.
- The resting and maximum heart rate (task 91).
- Correcting an entry older than the last five, and editing entries.
- Removing the last measures from the API's answer: older clients read them.

## Decisions

From the plan (2026-12-25):

- The card has FTP, weight and BMI, in this order. The measures are only on "Changes over time"; "Add measures" stays.
- Height, gender and age go in a new section of Settings.
- BMI is worked out by the API, never stored, and built test-first. The overview keeps answering the last measures.

Following from it, with no choice left:

- The API gets a way to clear a detail that isn't null in today's `PATCH /api/settings`, where null means "leave it": an older
  client's request would otherwise wipe the details. The plan chooses the way.
- The order of the lines on "Changes over time" doesn't change.

From the owner's answers (2026-12-25):

- Q1: the year of birth is stored. Rejected: the date of birth (more personal than anything needs), the age (wrong within a
  year).
- Q2: all three details now, gender as Woman, Man or Not given, and the card says that nothing uses gender and year of birth
  yet. Rejected: a fourth choice (task 91's formula has no constant for it); waiting for task 91.
- Q3: all optional and clearable; height 100–250 cm with at most one decimal; year from 1900 to the current year minus 16.
  Rejected: whole centimetres; a required height.
- Q4: the week's average as the tile shows it, BMI to one decimal, halves away from zero. Rejected: the last weighing.
- Q5 (the owner, against the recommendation): the tile has the number and a short description. Rejected: only the number.
  Accepted: BMI can't tell muscle from fat, so it can misjudge people who lift. The WHO's ranges and the wording in the table
  were approved with this spec.
- Q6: the tile is always there; without a height it leads to Settings, without a weight it says so, and with a value it does
  nothing. The hints: "Add your height" ("Dodaj wzrost") and "Add a weight first" ("Najpierw dodaj wagę"). Rejected: no tile
  until there is a BMI; the list of weights on a tap.
- Q7: a button in the header of "Changes over time", "Last added measures" ("Ostatnio dodane pomiary"), on a line of its own on a
  phone. Rejected: a link in the "Add measures" form.
- Q8: the Add buttons follow the tiles: FTP, weight, measures. Rejected: today's order.
- Q9: on a phone the FTP has a row, with weight and BMI side by side under it. Rejected: one row; a row each.
- Q10: a new item in the privacy policy, with the texts under Scope changes, and a new `legalVersion`; the consent checkbox
  stays, as height is a body measure. No email and no 14-day wait, as the owner's is the only real account (confirmed
  2026-12-25). If another is created before the merge, this is decided again. Rejected: naming the details in the checkbox.
- Q11: the demo has 183 cm, man, born in 1990. Rejected: only a height.

## Open questions

None.

## Scope changes

Applied to `project-scope.md` when built.

- **Body measures**, One card: three tiles, FTP, weight and BMI; their rows, what a tap does, the order of the buttons. The
  measures' tiles, and the dash for a measure never taken, go. "The last value of each measure" is only answered by the API,
  for older clients.
- **Body measures**, a new part, BMI: the rule, its weight and rounding, the ranges and
  their descriptions, and what shows without a height or a weight.
- **Body measures**, Changes over time: the button that opens the last added measures.
- **Accounts**: the three details in Settings, with their limits, optional and clearable; what each is used for; the export's
  settings; the demo's details.
- **Non-functional requirements → Privacy**: the three details, and which consent covers the height.

**The privacy policy**, "What we keep", a new item after the body measures
(`web/projects/workouterr/public/i18n/legal/{en,pl}.json`), for the owner's approval:

- EN: "Your body details, if you add them in Settings: height, gender and year of birth. The height is used to work out your
  body mass index (BMI), which is not stored."
- PL: "Twoje dane o ciele, jeśli podasz je w Ustawieniach: wzrost, płeć i rok urodzenia. Wzrost służy do obliczania wskaźnika
  masy ciała (BMI), którego nie zapisujemy."

**`docs/design/README.md`**: the "Body details" card joins the list of what isn't in the mockups, and "Settings in one column"
names it. Feature notes: `api/CLAUDE.md` (Body measures, settings), and the `CLAUDE.md` files of Demo, Measures and Settings.
