---
task: 71
status: approved
---

# 71. Weight and body measures

## Why

Training shows in the body as well as in the logged sets, and today the app has no place for it. The user should record
their body weight a few times a week and four measures now and then, and see where they stand. A single weighing swings
with water and meals, so the page shows the week's average, not the last value. Every entry is stored, so a history or
a chart can come later.

## Today

- **Body data**: none, in the database, the API or the app. The only weights are the ones lifted.
- **Numbers**: weights are `numeric` / `decimal` with at most 2 places, and the app reads a point or a comma.
- **Weeks**: the start page's week card runs Monday to Sunday in every language, by local dates; the browser works out
  the week and asks the API for its dates.
- **Sidebar**: Training (Home, History), Library (Exercises, Routines, Plans), Progress (Charts), Account (Settings).
- **Export**: `workouterr-export.json` holds every kind of record; `activities` was added later as an optional field,
  with the format version kept at 1. `sets.csv` holds logged sets only.
- **Account deletion**: one delete of the user's row, everything else cascades. A test fails when a table linked to the
  user isn't counted in it.
- **Demo accounts**: a template fills routines, a plan, 12 sessions and 12 activities, dated back from the creation day.
- **Legal texts**: "What we keep" in the privacy policy lists the stored data item by item, with no body measures. The
  consent checkbox speaks of "my workout data". Both texts share one version, `legalVersion`, now `2026-12-22`; a later
  date asks every account again after login. The app has no feature that emails all users.

## Behaviour

**The page**

- The sidebar's Progress group has a second link, "Measures" ("Pomiary"), which opens `/measures`.
- The page has two cards, Weight and Measures, each with its button: "Add weight" and "Add measures".
- The Weight card shows the average of this week's weights, with one decimal, and how many entries it comes from
  ("81.9 kg, from 3 entries"). The week is the week card's: Monday to Sunday, on the device's date.
- In a week with no weight yet, the card shows the last week that has one, labelled with that week's dates instead of
  "This week".
- Beside the average, the card shows the difference from the week before the one shown ("0.4 kg less than the week
  before"), in a neutral colour; nothing when that week has no weight.
- The Measures card shows the last value of the neck, arm, waist and leg in cm, each with its date; a measure never
  added shows a dash.
- Each card lists its last five added entries, with their dates. Each can be deleted, after a confirmation; the average
  and the last values follow at once.
- Without any entry, a card says so in one line and keeps its button.

**Adding**

- "Add weight" opens a dialog with the weight and the date, today at first. Any earlier date can be picked, no later
  one.
- "Add measures" opens one dialog with the four measures and the date. At least one measure is needed. A short
  hint under each says where to measure: neck "just below the larynx"; arm "upper arm, relaxed, at its widest"; waist
  "at the navel"; leg "thigh, at its widest". The arm's and leg's add "always the same side".
- Both accept a decimal point or comma, and say on the field when a value is out of its limits: a weight is
  20–400 kg with at most 2 decimals, a measure 10–250 cm with at most 1.
- Saving closes the dialog and updates the card. A failed save keeps the dialog open with what was typed and says why.
  Cancel, Escape and a tap outside ask before throwing away a change, like every form.
- Two weights on one day are two entries, and both count.

**Around it**

- The export has both kinds of entry; deleting the account deletes them.
- A new demo account starts with four weeks of weights and two sets of measures.
- After the deploy, every account is asked once to accept the new legal texts, which name body measures.

### The demo's entries

"Days ago" counts from the creation day; the values are the same in both languages. The weights repeat every 7 days, so
every full week has three.

| Days ago | Weight, kg | Days ago | Weight, kg |
| -------: | ---------: | -------: | ---------: |
|       26 |       83.1 |       12 |       82.3 |
|       24 |       82.8 |       10 |       82.4 |
|       22 |       82.9 |        8 |       82.0 |
|       19 |       82.6 |        5 |       82.1 |
|       17 |       82.7 |        3 |       81.8 |
|       15 |       82.4 |        1 |       81.7 |

| Days ago | Neck, cm | Arm, cm | Waist, cm | Leg, cm |
| -------: | -------: | ------: | --------: | ------: |
|       23 |     38.5 |    35.5 |        88 |      58 |
|        2 |     38.5 |      36 |      86.5 |    58.5 |

## Acceptance criteria

**Adding, API**

- **AC-1** Given a logged-in user, when they add a weight with a date, then it is stored exactly as sent (`82.35`) and
  answered with its ID. _(API test)_
- **AC-2** Given a weight at each limit, then it is accepted; just outside, with too many decimals, or missing, then the
  answer is a 400 naming the field, and nothing is stored. _(API test)_
- **AC-3** Given measures with all four values, or any one of them, then they are stored; with none, or with one outside
  its limits, then the answer is a 400 and nothing is stored. _(API test)_
- **AC-4** Given a date later than today anywhere on Earth, then both kinds are refused with a 400; an earlier date, or
  the date it already is in the furthest time zone, is accepted. _(API test, fixed clock)_

**The week's average, API**

- **AC-5** Given a week with one weight, then the average is that weight and the count 1; with several, their mean and
  their count. _(API test)_
- **AC-6** Given weights on the Sunday before and the Monday after the week, then neither counts; on the week's own
  Monday and Sunday, both do. _(API test)_
- **AC-7** Given weights whose mean falls halfway between two tenths (`82.20` and `82.30`), then the average is rounded
  away from zero (`82.3`), from the exact sum. _(API test)_
- **AC-8** Given two weights on one day, then both count. _(API test)_
- **AC-9** Given no weight in the current week, then the answer is the latest earlier week that has one, with that
  week's dates; given no weight at all, then there is no average. _(API test)_
- **AC-10** Given weights in the shown week and in the one right before, then the difference is the shown average minus
  the earlier one, both as rounded; with none right before, there is no difference. _(API test)_

**Last measures and entries, API**

- **AC-11** Given entries with different measures, then each measure's last value is the one with the latest date, the
  one added later on the same date, whichever entry holds it. _(API test)_
- **AC-12** Given more than five entries of a kind, then the page's list gets the five added last, latest first, one
  dated back included. _(API test)_
- **AC-13** Given an entry, when its owner deletes it, then it is gone, and the average and last values are worked out
  without it. _(API test)_

**Privacy, export, deletion, demo**

- **AC-14** Given two users, then neither sees the other's entries in any answer, and deleting the other's is a 404 that
  deletes nothing. Without a login every endpoint answers 401. _(API test)_
- **AC-15** Given entries of both kinds, then `workouterr-export.json` has all of them, oldest first, with the format
  version still 1. _(API test)_
- **AC-16** Given a deleted account, then no row of either kind is left, and another user's stay. _(API test: the
  existing deletion tests, with the new tables counted)_
- **AC-17** Given entries added, refused and deleted, then no log line holds a weight or a measure. _(API test)_
- **AC-18** Given a new demo in either language, then it has the template's weights and measures, all dated before the
  creation day on the visitor's clock, and every full week has three weights. _(API test)_
- **AC-19** Given an expired demo with entries, when the daily job runs, then they are deleted with it. _(API test)_

**The app**

- **AC-20** Given entries, then the page shows the average, its count, the difference, the four values with their dates
  and both lists; an earlier week's average has that week's dates as its label. _(web unit test)_
- **AC-21** Given no entries, then each card says so and has its button; given a failed load, then the page says so and
  "Try again" asks again. _(web unit test)_
- **AC-22** Given the weight dialog, when `82,4` or `82.4` is typed and saved, then `82.4` is sent as a number with the
  chosen date, and the card updates. _(web unit test)_
- **AC-23** Given the measures dialog, then one value is enough, a comma is accepted, empty fields are left out of the
  request, and saving with none says at least one is needed. _(web unit test)_
- **AC-24** Given a value outside its limits, then the field says so and nothing is sent; given a failed save, then the
  dialog stays open with the typed values and an error. _(web unit test)_
- **AC-25** Given an entry in a list, when Delete is confirmed, then it is deleted and the card updates; cancelled,
  nothing is sent. _(web unit test)_
- **AC-26** Given the page left open into a new week, when it is shown again, then it asks for the new week.
  _(web unit test)_
- **AC-27** The sidebar links the page, with its name for screen readers and a tooltip when narrow. _(web unit test)_

**Legal texts**

- **AC-28** The privacy policy names body measures in both languages, the consent checkbox names them, and
  `legalVersion` is the day of the deploy, later than `2026-12-22`. _(web unit test for the texts; the date is checked
  by hand before the merge)_

**Whole flow**

- **AC-29** Given a new user, when they open Measures from the sidebar and add two weights and a set of measures, then
  the page shows the average of the two and the measures: once in English and the light theme, once in Polish and the
  dark theme with decimal commas. _(end-to-end, both iPad projects)_
- **AC-30** The new page and dialogs are readable in both themes on the iPad, in landscape and portrait. _(manual check:
  contrast and layout are judged by eye)_
- **AC-31** The API changes only add to the contract, and every check of both sides passes. _(the checks)_

## Out of scope

- A history or chart of weights and measures, and any list beyond the last five entries.
- Editing an entry in place, goals, BMI, body fat, pounds and inches, reminders.
- Body data from Garmin or Strava.
- A CSV of the entries in the export: the JSON holds them.
- A feature that emails all users about new legal texts.
- **Noticed**: the terms still say a started session "can be recorded without" a connection "and is sent once you are
  back online". Offline support was removed on 2026-12-19. The new version fixes it.

## Decisions

- 2026-12-22 (the plan): one page of its own with its own sidebar link; two buttons, two dialogs; the average is worked
  out in the API from exact decimals; no history or chart in this task.
- 2026-12-22: the week is the week card's (Monday to Sunday, the device's date), so "this week" means one thing in the
  app.
- 2026-12-22: an entry holds a calendar date, not a moment with a time zone. A weighing belongs to a day, and a date
  can't move to another week when the user travels.
- 2026-12-22: the link sits under Progress, beside Charts, as it shows how the user changes. It gets a ruler icon.
- 2026-12-22: the export gains optional fields and stays at format version 1, as with `activities` (task 63).
- 2026-12-22, Q1: a week without a weight shows the last week that has one, labelled with its dates. Rejected: an empty
  card, which would hide the average every Monday.
- 2026-12-22, Q2: the average has one decimal, halves rounded away from zero (82.25 becomes 82.3; .NET's default would
  give 82.2), and the number of entries beside it. Rejected: two decimals (more exact than a home scale); no count.
- 2026-12-22, Q3: two weights on one day both count, a plain mean of the week's entries. Rejected: one a day, the later
  replacing the earlier (drops an entry silently); the day's mean first (hard to explain beside the count).
- 2026-12-22, Q4: any one measure is enough, and the page shows the last value of each with its own date. Rejected: all
  four required; showing the last entry as saved (a waist-only entry would blank the rest).
- 2026-12-22, Q5: the date can be chosen, today at first and never later. Each card lists its last five added entries
  with Delete; no edit. An older mistake waits for the history. Rejected: edit and delete (another endpoint per kind
  and a second mode in both dialogs, for one to four numbers); always today with no correction.
- 2026-12-22, Q6: the weight is compared with the week right before the one shown, with no red or green, as the app
  doesn't know the user's goal. Rejected: comparing the measures too (taken at uneven intervals); no comparison.
- 2026-12-22, Q7: the arm is the upper arm and the leg the thigh, one value each, always the same side. Rejected: the
  calf; left and right apart.
- 2026-12-22, Q8: weight 20–400 kg with 2 decimals, every measure 10–250 cm with 1 decimal. Rejected: a range for each
  measure (four pairs of limits, and a risk of refusing a real value).
- 2026-12-22, Q9: a new demo starts with the entries in the tables above. Rejected: two empty cards.
- 2026-12-22, Q10: the legal texts and the consent get a new version, with the texts under Scope changes approved by
  the owner. No email and no 14-day wait: the owner's is the only real account, so there is nobody to tell. If another
  is created before the merge, this is decided again. `legalVersion` is set to the day of the deploy as the last step
  before the merge. It must be later than `2026-12-22`, the current version's date, or nobody would be asked again.

## Open questions

None.

## Scope changes

**`project-scope.md`**

- **New section, Body measures**, after Progress: the behaviour above and the settled answers.
- **Accounts → Demo accounts**: the template also has weights and body measures.
- **Accounts → Export all data**: the list gains body measures, in two optional fields; the format version stays 1.
- **Accounts → consent page**: "processing workout data" becomes "processing workout data and body measures".
- **Non-functional requirements → Privacy**: body measures are processed on the same explicit consent as workout data
  (task 71).

**Legal texts and consent**, approved 2026-12-22 (new or changed words only; `public/i18n/legal/{en,pl}.json` and `{en,pl}.json`)

- _What we keep_, a new item after the training:
  - EN: "Your body measures, if you add them: your body weight and your neck, arm, waist and leg measurements, each with
    its date."
  - PL: "Twoje pomiary ciała, jeśli je dodasz: masa ciała oraz obwody szyi, ramienia, talii i nogi, każdy z datą."
- _Your workout data and health_, the first sentence:
  - EN: "Workout records (what you lift, how often, how you feel about a set) and body measures can say something about
    your health, which the GDPR treats as a special category of data."
  - PL: "Zapisy treningów (co dźwigasz, jak często, jak oceniasz serię) i pomiary ciała mogą mówić coś o Twoim zdrowiu, a
    takie dane RODO zalicza do szczególnych kategorii."
- _Why we use it_, the first item: "history, progress, records and body measures" / "historia, postępy, rekordy i pomiary
  ciała".
- _Terms, The service_: "progress charts, personal records and body measures" / "wykresy postępów, rekordy i pomiary
  ciała".
- _Terms, What you need_: "an internet connection;" / "połączenia z internetem;", without the part on offline recording.
- _Consent page_, the checkbox:
  - EN: "I consent to Workouterr processing my workout data and body measures, which can say something about my health, to
    show them back to me in the app. I can withdraw this consent at any time by deleting my account."
  - PL: "Wyrażam zgodę na przetwarzanie przez Workouterr danych o moich treningach i pomiarów mojego ciała, które mogą
    mówić coś o moim zdrowiu, w celu pokazywania mi ich w aplikacji. Mogę ją w każdej chwili wycofać, usuwając konto."
- _Consent page_, the introduction: "keeping your workout data and body measures" / "przechowywanie danych o Twoich
  treningach i pomiarów ciała".
