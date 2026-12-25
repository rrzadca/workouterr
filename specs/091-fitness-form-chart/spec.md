---
task: 91
status: approved
---

# 91. Fitness, fatigue and form chart

## Why

The Progress page shows volume and distances apart, and nothing that puts a ride, a walk and a gym session together. The
owner wants one chart that does, like Strava's "Fitness & Freshness" (plan, task 91): how much training has built up, how
tiring the last days were, and the balance of the two.

## Today

- **The Progress page** has four cards, each with its own request: volume, bike distances, bike distance by year, walking
  and running distances. None uses time or heart rate.
- **Activities** (Strava archive, Garmin) store the moving and elapsed time and the average and maximum heart rate. Any of
  them can be missing, and the archive writes 0 for some. No power is stored.
- **Gym sessions** store a start, a finish and when each set was logged. They have no heart rate. A forgotten one is finished
  by hand, at a time the user can change.
- **Older gym training** is in the archive as Weight Training activities, some with a heart rate from the watch, some
  without. Those that match a session in the app are left out at the import.
- **Settings → Body details** has the height, gender and year of birth. The card says that nothing uses the last two yet.
- **The chart card** (`ChartCard`) is shared with the Measures page. It draws a marker on every point, writes every point in
  the screen readers' table, and its box has a row per line, with room for seven rows.
- **The privacy policy** says "no profiling", and names the height, gender and year of birth, but no heart rate of the user's
  own. `legalVersion` is `2026-12-25`.

## Behaviour

**The training load**

- Every finished session and stored activity gets a load, a whole number for how hard it was. It is worked out each time and
  never stored, so an edit, a delete, an import or a changed detail in Settings shows the next time the page loads.
- **With a heart rate**: Banister's TRIMP (Q1). The heart rate's _fraction_ is how far the average lies between the resting
  heart rate (0) and the maximum (1), kept within those ends. The load is:
  - man: minutes × fraction × 0.64 × e^(1.92 × fraction)
  - woman: minutes × fraction × 0.86 × e^(1.67 × fraction)
  - gender not given: the mean of the two
- The minutes are the moving time, or the elapsed time when there is no moving time. With neither, the load is 0.
- **Without a heart rate** (none, or 0), or while the user's resting or maximum heart rate isn't known: the same formula, with
  the sport's fixed fraction (Q3), in the table below.
- **Gym training**, a session or a Weight Training activity: the same formula with a fixed fraction of 0.4 and at most 2
  hours, whatever the heart rate (Q4). A session without a logged set has a load of 0. One in progress doesn't count yet.
- Each load is rounded to a whole number, halves away from zero. A day's load is the sum of its rounded loads, by the local
  start date. A day without training is 0.

| Sport                                               | Fraction | An hour (man) |
| --------------------------------------------------- | -------- | ------------- |
| Walk                                                | 0.3      | 20            |
| Hike, e-bike ride, e-mountain bike ride             | 0.4      | 33            |
| Ride, gravel ride, mountain bike ride, virtual ride | 0.6      | 73            |
| Run, trail run, virtual run                         | 0.7      | 103           |
| Every other sport, and an activity without a type   | 0.5      | 50            |

**Fitness, fatigue and form** (Q5)

- Both start at 0 before the first day with a load. Each day, fitness moves 1/42 of the way from its value to the day's load,
  and fatigue 1/7 of the way.
- They are kept unrounded from day to day and shown as whole numbers, halves away from zero.
- Form is the shown fitness minus the shown fatigue of the same day, so the three always add up. It can be negative.

**The card on Progress**

- "Fitness, fatigue and form" is the first card on the page (Q9). A user without any load doesn't see it.
- Three lines, a point a day, for 3 months or 1 year (at first), as on the other charts. The lines run from the period's first
  Monday, or from the first day with a load when that is later, to today, also when the last training was long ago. Later
  sessions and activities wait.
- The history before the period always counts, so a day has the same numbers in both periods.
- The axis has whole numbers without a unit. It always includes 0, and goes below it when form does.
- The lines have no markers, as a year has 366 points. Only a chart with a single day, the first of a history, has a round dot
  for each line, as there is no line to draw yet. They differ in colour and in stroke: fitness thick, fatigue thin, form
  dashed. The legend shows the strokes (Q6).
- A tap or a hover opens the box: the date, the three numbers, and under them that day's sessions and activities, each with
  its name and load (Q7). A day without training has only the three numbers.
- Under the title the card says that the numbers are estimates and what they come from (Q8): "Estimated from the time and
  heart rate of your training. It takes about six weeks of history to settle." / "Szacowane na podstawie czasu i tętna z
  treningów. Potrzeba około sześciu tygodni historii, żeby wartości się ustabilizowały."
- While the resting heart rate is missing, a hint follows, with a link to Settings: "Add your resting heart rate in Settings
  for a better estimate." / "Dodaj tętno spoczynkowe w Ustawieniach, żeby szacunek był dokładniejszy."
- Form has no label such as "fresh" or "tired".
- Loading, a failed load and "Try again" work as on the other cards.

**Settings**

- "Body details" gets two more optional fields: resting heart rate (30–100) and maximum heart rate (120–230), whole beats per
  minute. Each can be cleared, and the card's one button saves them with the rest (Q2).
- Without a maximum it is estimated from the year of birth: 208 − 0.7 × age, rounded to a whole number. The age is the
  activity's year minus the year of birth. A typed maximum always wins.
- The card's text says what each detail is used for.

**Privacy, export and demo**

- The privacy policy names the two heart rates and what the details are for, and no longer says "no profiling" (Q10). So every
  account is asked to accept it once after the deploy.
- The export has the two fields with the settings. Loads and the three numbers aren't stored, so they aren't in it. Deleting
  the account deletes the fields.
- A new demo has both heart rates, so its card is full (Q11).

### Worked examples

A resting heart rate of 60 and a maximum of 185, unless the row says otherwise.

| Training                                                | Fraction         | Gender    | Worked out | Load |
| ------------------------------------------------------- | ---------------- | --------- | ---------- | ---- |
| Ride, 60 min, average 140                               | 80 / 125 = 0.64  | man       | 83.98      | 84   |
| The same                                                | 0.64             | woman     | 96.16      | 96   |
| The same                                                | 0.64             | not given | 90.07      | 90   |
| The same, no maximum, born in 1990, in 2026 (182.8→183) | 80 / 123 = 0.650 | man       | 87.07      | 87   |
| Ride, 60 min, no heart rate                             | 0.6 (fixed)      | man       | 72.91      | 73   |
| Walk, 45 min, no heart rate                             | 0.3 (fixed)      | man       | 15.37      | 15   |
| Gym session, 72 min                                     | 0.4 (fixed)      | man       | 39.73      | 40   |
| Gym session left open, 5 h (counts as 2 h)              | 0.4 (fixed)      | man       | 66.22      | 66   |
| Ride, 60 min, average 190 (above the maximum)           | 1                | man       | 261.92     | 262  |
| Walk, 45 min, average 58 (below the resting one)        | 0                | man       | 0          | 0    |

A new history, for a man: the ride on day 1, nothing on day 2, the gym session (72 min) and the walk on day 3, then nothing.

| Day | Load         | Fitness   | Fatigue     | Form |
| --- | ------------ | --------- | ----------- | ---- |
| 1   | 84           | 2.000 → 2 | 12.000 → 12 | −10  |
| 2   | 0            | 1.952 → 2 | 10.286 → 10 | −8   |
| 3   | 40 + 15 = 55 | 3.215 → 3 | 16.673 → 17 | −14  |
| 4   | 0            | 3.139 → 3 | 14.292 → 14 | −11  |
| 7   | 0            | 2.920 → 3 | 9.000 → 9   | −6   |

## Acceptance criteria

**The load**

- **AC-1** Given each row of the first table, then the load is the one in it. _(domain case)_
- **AC-2** Given an average heart rate that is missing or 0, or no resting heart rate, or neither a maximum nor a year of
  birth, then the sport's fixed fraction is used. A sport not in the table of sports, or none, has 0.5. _(domain case)_
- **AC-3** Given no moving time, or 0, then the elapsed time counts; with neither the load is 0. _(domain case)_
- **AC-4** Given a gym session of just under, exactly and over 2 hours, then the last two have the same load. A Weight Training
  activity of the same length has the session's load, with or without a heart rate. A session without a logged set has 0.
  _(domain case)_
- **AC-5** Given a year of birth and no maximum, then activities of two years use the estimate of their own year; given a
  maximum too, both use the maximum. _(domain case)_

**The three numbers**

- **AC-6** Given the history of the second table, then every day has its values. Two trainings on one day count as their sum.
  _(domain case)_
- **AC-7** Given an empty history, or only loads of 0, then there are no points. _(domain case)_
- **AC-8** Given a history older than the period, then the first day shown carries it, and a date has the same three numbers in
  both periods. _(domain case)_
- **AC-9** Given a last training weeks ago, then the points run to today. Given a training after today, then it doesn't count.
  _(domain case)_

**The API**

- **AC-10** Given sessions and activities, then the answer has a point for every day of the period, and each day's trainings
  with their name, kind and load, whose sum is the day's load. A session in progress isn't there. _(API test)_
- **AC-11** Given a session late in the evening in another time zone, or an activity near midnight, then it counts on its local
  start date. _(API test)_
- **AC-12** Given an answer, when a session is edited or deleted, an activity deleted, or a detail changed or cleared, then the
  next answer follows. _(API test)_
- **AC-13** Given two users, then neither's sessions, activities or details change the other's answer. Without a login it is
  401; an unknown period is 400. _(API test)_
- **AC-14** Given a resting heart rate of 29, 101 or 60.5, or a maximum of 119, 231 or 185.5, then the answer is 400 and
  nothing is stored. 30, 100, 120 and 230 are accepted. _(API test)_
- **AC-15** Given both stored, when one is cleared, then the other details stay. An older client's save, without the two
  fields, leaves them as they are. _(API test)_
- **AC-16** The export has both fields, and deleting the account leaves nothing of them. No log line has a heart rate or a
  load. _(API test)_
- **AC-17** The contract is only added to: settings without the new fields are still valid for the browser's schemas.
  _(OpenAPI check, web unit test)_

**The card**

- **AC-18** Given points, then the card is the first on the page, with the three lines in the order fitness, fatigue, form,
  and opens on 1 year. The other period can be picked. Without any load there is no card. _(web unit test)_
- **AC-19** Given a negative form, then the axis goes below 0; given only positive values, it still includes 0. _(web unit
  test)_
- **AC-20** Given a tapped or hovered day, then the box has its date, the three numbers (a negative one with a minus) and its
  trainings with their loads, by start time. With more than four, it has the first three and "N more" with the sum of their
  loads. A day off has no trainings. _(web unit test)_
- **AC-21** The lines have no markers, except a dot each when there is only one day, and differ in stroke as well as colour, in the drawing, the legend and the box. The
  other charts look as before. _(web unit test)_
- **AC-22** The screen readers' table has the three numbers of every Sunday in the period and of today. _(web unit test)_
- **AC-23** Given a failed load, then the card says so and can try again, and the other cards still show. _(web unit test)_
- **AC-24** The card says that the numbers are estimates, in both languages. _(web unit test)_
- **AC-29** Given no resting heart rate, then the card has the hint, and its link opens Settings. Given one, there is no hint.
  _(web unit test)_

**Settings, privacy and the whole flow**

- **AC-25** Given the Body details card, then it shows both stored heart rates, sends valid ones on Save, clears an emptied
  one, and shows an error on a wrong one and sends nothing. Its text no longer says that a detail is unused. _(web unit
  test)_
- **AC-26** The privacy policy has the texts under Scope changes in both languages. _(web unit test)_ `legalVersion` is the
  day of the deploy, later than `2026-12-25`. _(manual check: the date is known only then)_
- **AC-27** Given a new demo, created on any day of the week, then it has both heart rates and a point for every day of both
  periods. _(API test)_
- **AC-28** Given a user with sessions and activities, when they open Progress and tap a day with training, then the box shows
  it, inside the card. When they then save a resting heart rate in Settings, the numbers follow. In English and the light
  theme, and in Polish and the dark one, on an iPad-sized and a phone-sized viewport. _(end-to-end)_

## Out of scope

- Matching Strava's numbers: its formula isn't public, and power isn't stored.
- A load from power or FTP, from heart-rate zones or from the heart rate over time. Only the average is stored, which
  understates intervals.
- The load of a single training anywhere but in the box: not in History, not in the week card.
- A history of the resting or maximum heart rate. The current values apply to the whole history.
- Opening a training in History from the box.
- Advice, predictions, and labels such as "fresh" or "tired".
- Picking a calendar year (task 92, which adds its select to this chart too, if that is the owner's answer there).

## Decisions

From the plan (2026-12-25):

- The sources are all finished sessions and all stored activities. Fitness is over 42 days, fatigue over 7, form is their
  difference.
- The API works everything out from the whole history on each request, never stored, test-first. The rule is C# only.

Following from it, with no choice left:

- The two limits can't cross (100 is below 120, and the estimate stays above 100 until an age of 154), so no rule between the
  fields is needed.
- The loads aren't weights: e^x has no exact decimal, so the "exact decimals" rule doesn't apply. The whole-number loads and
  the shown values are what the domain cases fix.

From the owner's answers (2026-12-25), each the recommendation:

- Q1: Banister's TRIMP, unscaled; without a gender, the mean of the two formulas. Rejected: scaling an hour at threshold to
  100 (needs the threshold heart rate); minutes × fraction (an easy hour and a hard half hour come out the same).
- Q2: two optional fields in Body details, 30–100 and 120–230, whole. An empty maximum is 208 − 0.7 × age (Tanaka), with the
  age in the activity's year, so the past doesn't change every 1 January. The resting one is never guessed. Rejected: 220 − age
  (too low for older people); the highest one stored (one spike of a watch would lower every load). Accepted: a new resting
  heart rate changes the whole history.
- Q3: a fixed fraction per sport where there is no heart rate. The fractions are estimates, not published values, compared only
  with the archive's sample. Rejected: no load, as a forgotten strap would look like a day off.
- Q4: gym training is time × 0.4, at most 2 hours, for Weight Training activities with a heart rate too. Rejected: their heart
  rate, which understates lifting (in the sample, 11 against 24 for the same training logged in the app), so fitness would
  seem to rise when the app came into use; the time to the last logged set, which ignores a corrected finish.
- Q5: steps of 1/42 and 1/7, form from the same day's shown values, whole numbers. Rejected: 1 − e^(−1/42), which can't be
  checked by hand; the day before's form, and form rounded on its own, as the three numbers wouldn't add up.
- Q6: daily points in both periods, lines without markers, and a table of Sundays and today. Rejected: weekly points for a year
  (the box couldn't show a day); markers (366 overlap into a band).
- Q7: up to four trainings in the box, else three and "N more". Rejected: all of them (cut on a phone); only the day's load.
- Q8: one sentence, always there, and the hint while the resting heart rate is missing. "Settle" is meant loosely: with steady
  training, fitness is at about 63% of its level after six weeks. Rejected: hiding the first 42 days.
- Q9: the first card on the page. Rejected: the last.
- Q10: the texts under Scope changes, in place of "no profiling", and a new `legalVersion`. No email and no 14-day wait, as
  the owner's is the only real account (confirmed 2026-12-25). If another is created before the merge, this is decided again. Rejected: naming the heart
  rates only.
- Q11: the demo has a resting heart rate of 60 and a maximum of 185. Rejected: only the resting one.

From the plan stop (2026-12-25):

- A chart with a single day draws a dot for each line (plan, Q1). Rejected: an empty drawing; no card until the second day.

## Open questions

None.

## Scope changes

Applied to `project-scope.md` when built.

- **Progress**, a new part, "Fitness, fatigue and form": the load with and without a heart rate, the table of sports, gym
  training and its cap, the three numbers, the chart, its box and its sentence.
- **Accounts**: the two heart rates in Body details, with their limits, the estimated maximum, and what gender and year of
  birth are used for (now "Nothing uses the other two yet"); the export's settings; the demo's values.
- **Strava → Activities in the history** and **Garmin**: a stored activity also counts on this chart.
- **Non-functional requirements → Privacy**: the two heart rates, and the estimates in place of "no profiling".

**The privacy policy and the consent** (`web/projects/workouterr/public/i18n/legal/{en,pl}.json`, `i18n/{en,pl}.json`), for the
owner's approval:

- "What we keep", the body details:
  - EN: "Your body details, if you add them in Settings: height, gender, year of birth, and resting and maximum heart rate. The
    height is used to work out your body mass index (BMI), the others to estimate your training load, fitness, fatigue and
    form. None of these results is stored."
  - PL: "Twoje dane o ciele, jeśli podasz je w Ustawieniach: wzrost, płeć, rok urodzenia oraz tętno spoczynkowe i maksymalne.
    Wzrost służy do obliczania wskaźnika masy ciała (BMI), a pozostałe do szacowania obciążenia treningowego, kondycji,
    zmęczenia i formy. Żadnego z tych wyników nie zapisujemy."
- "Automated decisions":
  - EN: "The app suggests your next targets and routine from your own history, and estimates your BMI, fitness, fatigue and form
    from your data. The estimates can count as profiling under the GDPR. They are only shown to you, and we make no automated
    decisions about you with legal or similar effects."
  - PL: "Aplikacja podpowiada kolejne cele i rutynę na podstawie Twojej własnej historii oraz szacuje Twoje BMI, kondycję,
    zmęczenie i formę na podstawie Twoich danych. Takie szacowanie może być profilowaniem w rozumieniu RODO. Wyniki widzisz
    tylko Ty, a my nie podejmujemy wobec Ciebie zautomatyzowanych decyzji wywołujących skutki prawne lub podobnie istotne."
- The purpose, in "Your workout data and health" and in the checkbox:
  - EN: "to show them back to me in the app" becomes "to show them back to me in the app and to work out estimates from them"
    (in the policy, "to you").
  - PL: the same addition, "i obliczać na ich podstawie szacunkowe wartości", fitted to today's sentences.

**`docs/design/README.md`**: the new chart, and its lines without markers, join the list of what isn't in the mockups. Feature
notes: `api/CLAUDE.md` (Progress, Settings), and the `CLAUDE.md` files of Demo, Activities, Charts and Settings.
