---
task: 105
status: approved
---

# 105. BMI tile opens its ranges

## Why

The BMI's tile says "25.8, Overweight" and nothing more: not where the ranges begin, nor how far the normal one is. The
owner wants a tap on it to answer both (plan, task 105). This takes back a part of task 88, whose tile did nothing with a
value (`project-scope.md`, Body measures, BMI and One card).

## Today

- **The tile** (`BmiTile`) has the BMI, the name of its range and its weight's week, and can't be tapped. Without a height it
  is a link to Settings. With a height but no weight it is a dash and "Add a weight first", with nothing to tap.
- **The other two tiles** (`LatestTileButton`: the FTP, the weight) are buttons with a small arrow. Each opens the list of its
  last added entries; when the list closes, the page puts the focus back on the tile.
- **The rule** (`BmiRules`, C# only): the shown week's average weight, as rounded on its tile, divided by the square of the
  height, rounded to one decimal, halves away from zero. The range is read from that rounded number. The limits (18.5, 25.0,
  30.0) are only there.
- **The API**: `GET /api/body` answers `bmi` (value and range) and `hasHeight`. It sends neither the height nor any
  kilograms to the normal range.

## Behaviour

**The tile**

- With a value it is a button that looks and behaves like the weight's: a small arrow by its name, the same hover and focus.
  What it says stays: the BMI, the range, the week.
- Without a height it still leads to Settings. With a height but no weight it stays as it is (Q3).

**The dialog**, from top to bottom

- The title, "Your BMI" ("Twoje BMI").
- The BMI and the name of its range, as on the tile, and the weight it comes from with its week: "Average weight: 82.3 kg,
  This week". When this week has no weight, the week is the past one's dates, so it is clear that the kilograms count from
  an older average.
- How far the normal range is: how many kilograms to lose or to gain, or that the weight is in it. Below it, the normal
  weights for the user's height (Q1, Q2).
- The four ranges, lowest first, each with its name, its numbers and a sentence (Q4). The user's own is marked (Q5).
- A note on what the ranges are and what a BMI can't tell (Q4).
- Close. Escape and a tap beside the dialog close it too. The focus then goes back to the tile.

The kilograms are the difference between the week's average on the weight's tile and the nearest normal weight. The API works
them out on every call and nothing is stored.

**The texts**

| Range         | Numbers (EN / PL)               | English                                               | Polish                                                   |
| ------------- | ------------------------------- | ----------------------------------------------------- | -------------------------------------------------------- |
| Underweight   | below 18.5 / poniżej 18,5       | The weight is low for the height.                     | Waga jest niska w stosunku do wzrostu.                   |
| Normal weight | 18.5–24.9 / 18,5–24,9           | The weight is in the usual range for the height.      | Waga mieści się w typowym zakresie dla wzrostu.          |
| Overweight    | 25.0–29.9 / 25,0–29,9           | The weight is above the usual range for the height.   | Waga jest powyżej typowego zakresu dla wzrostu.          |
| Obesity       | 30.0 or more / 30,0 lub więcej  | The weight is well above the usual range for the height. | Waga jest znacznie powyżej typowego zakresu dla wzrostu. |

| Where             | English                                                      | Polish                                                    |
| ----------------- | ------------------------------------------------------------ | --------------------------------------------------------- |
| To lose           | 2.9 kg to lose to reach the normal range                     | 2,9 kg do zrzucenia, by wejść w zakres prawidłowy         |
| To gain           | 3.8 kg to gain to reach the normal range                     | 3,8 kg do przybrania, by wejść w zakres prawidłowy        |
| Neither           | Your weight is in the normal range                           | Twoja waga jest w zakresie prawidłowym                    |
| Normal weights    | Normal weight for your height: 58.8–79.4 kg                  | Prawidłowa waga dla Twojego wzrostu: 58,8–79,4 kg         |
| The weight behind | Average weight: 82.3 kg, This week                           | Średnia waga: 82,3 kg, Ten tydzień                        |
| The note          | These are the WHO's ranges for adults. A BMI can't tell muscle from fat, so it can be too high for people who lift weights. | To zakresy WHO dla dorosłych. BMI nie odróżnia mięśni od tłuszczu, więc u osób trenujących siłowo bywa zawyżone. |

**For clients**: the new fields are optional. A tab left open ignores them. The new page with an API that doesn't send them
opens the same dialog, with the user's range marked, but without the kilograms and the normal weights.

### Worked example

At 178.5 cm the normal weights are 58.8 to 79.4 kg; at 200 cm, 73.8 to 99.7 kg.

| Week's average | Height   | BMI  | Range         | To the normal range |
| -------------- | -------- | ---- | ------------- | ------------------- |
| 55.0 kg        | 178.5 cm | 17.3 | Underweight   | 3.8 kg to gain      |
| 58.7 kg        | 178.5 cm | 18.4 | Underweight   | 0.1 kg to gain      |
| 58.8 kg        | 178.5 cm | 18.5 | Normal weight | none                |
| 79.4 kg        | 178.5 cm | 24.9 | Normal weight | none                |
| 79.5 kg        | 178.5 cm | 25.0 | Overweight    | 0.1 kg to lose      |
| 82.3 kg        | 178.5 cm | 25.8 | Overweight    | 2.9 kg to lose      |
| 100.0 kg       | 178.5 cm | 31.4 | Obesity       | 20.6 kg to lose     |
| 73.8 kg        | 200 cm   | 18.5 | Normal weight | none                |
| 99.8 kg        | 200 cm   | 25.0 | Overweight    | 0.1 kg to lose      |

By hand, at 178.5 cm: the height squared is 3.186225 m². A BMI shows as 18.5 from 18.45, so from 58.786 kg, and the first
weight with one decimal is 58.8. It shows as 24.9 up to just under 24.95, so under 79.496 kg, and the last one is 79.4. At
200 cm both limits are exact halves, 73.8 and 99.8 kg. A half rounds up, so 73.8 is normal and 99.8 isn't.

## Acceptance criteria

**The rule**

- **AC-1** Given each row of the worked example, then the BMI, the range, the normal weights and the kilograms to gain or to
  lose are the ones there. _(domain case)_
- **AC-2** Given no height, or no weight, then there is no BMI, no normal weights and no kilograms. _(domain case)_
- **AC-3** Given the lightest and heaviest normal weight of any height from 100 to 250 cm, then their BMI is in the normal
  range, and 0.1 kg further out it isn't. _(domain unit test over every height)_

**The API**

- **AC-4** Given weights and a height, then the overview has the normal weights and the kilograms, from the average it
  answers, and they follow an added or deleted weight and another height. _(API test)_
- **AC-5** The contract is only added to, and an answer without the new fields is still valid for the browser's schemas.
  _(OpenAPI check, web unit test)_

**The tile**

- **AC-6** Given a BMI, then the tile is a button that opens a dialog, with the arrow, and its name for a screen reader is what
  it says: the BMI, the range and the week. _(web unit test)_
- **AC-7** Given no height, then the tile is a link to Settings; given a height and no weight, it can't be tapped. _(web unit
  test)_

**The dialog**

- **AC-8** Given a BMI in each of the four ranges, then the dialog has the BMI, all four ranges in order with their numbers and
  sentences, and only the user's own marked, in words too. _(web unit test)_
- **AC-9** Given kilograms to gain, to lose, or neither, then the dialog says which, with one decimal, and has the normal
  weights in all three. _(web unit test)_
- **AC-10** Given a past week's average, then the dialog names that week by its dates. _(web unit test)_
- **AC-11** Given an answer without the new fields, then the dialog has the BMI and the ranges with the user's own marked, and
  nothing about kilograms. _(web unit test)_
- **AC-12** The numbers of the ranges in the dialog are the limits the API's rule uses. _(web unit test against the shared
  domain cases at each limit)_
- **AC-13** Given Polish, then every text is in Polish and every number has a decimal comma. _(web unit test)_
- **AC-14** When the dialog is closed with its button or with Escape, then the focus is on the BMI's tile. _(web unit test,
  end-to-end)_
- **AC-15** Given a user with a weight and a height, when they tap the tile, then the dialog shows their range and kilograms,
  and nothing in it is cut or scrolls sideways. In English and the light theme, and in Polish and the dark one, on an
  iPad-sized and a phone-sized viewport. _(end-to-end)_
- **AC-16** The tiles still stand in their rows, equally wide, with no value cut. _(existing end-to-end test)_

## Out of scope

- A target weight, advice on reaching the normal range, or how long it would take.
- Ranges by age or gender, and anything about BMI over time.
- Editing the height or adding a weight from the dialog.
- Sending the height itself in the overview: nothing here needs it.
- "Changes over time" (task 107).

## Decisions

From the plan (2026-12-26):

- With a value the tile is a button, the same component as the other two, and opens a dialog with the BMI, the four ranges,
  the user's own marked, and the kilograms to the normal one. Without a height it still leads to Settings.
- The kilograms are worked out in the API from exact decimals (`BmiRules`), cases first, never stored, and sent as optional
  fields. The browser doesn't compute weights.

Following from it, with no choice left:

- The kilograms count from the week's average, as the BMI does. From the last weighing they could contradict the tile.
- Obesity is told the distance to the normal range too, not to overweight.

From the owner's answers (2026-12-26), each as recommended:

- Q1: a weight is normal when its BMI, rounded as on the tile, is 18.5 to 24.9. The normal weights have one decimal, rounded
  into the range. Rejected: the exact limits, with which the tile and the dialog could contradict each other.
- Q2: the dialog names the normal weights in every range, "for your height", without the centimetres. Rejected: only the
  kilograms to gain or lose.
- Q3: with a height but no weight the tile does nothing, as before. Rejected: opening "Add weight", or the ranges alone.
- Q4: the texts under Behaviour. Rejected: longer ones that name health risks, too close to medical advice.
- Q5: the user's range has the accent colour and the words "Your range", the same for all four. Rejected: green, amber and
  red, which judge.
- Q6: an open dialog keeps the numbers it opened with, whatever the page behind it loads. Rejected: following the page, as
  nothing changes inside this dialog.
- Q7: the privacy policy and `legalVersion` stay: the same height, for the same purpose, and still nothing stored. Rejected:
  naming the normal weights there, which would ask every account to accept it again.

## Open questions

None.

## Scope changes

Applied to `project-scope.md` when built.

- **Body measures**, BMI: the normal weights for a height, the kilograms to them, their rounding, and that they are worked out
  in the API and never stored.
- **Body measures**, One card: a tap on the BMI opens the dialog with its ranges, in place of "does nothing else"; without a
  height it still opens Settings.

Also `docs/design/README.md` (the dialog isn't in the mockups), and the notes in `api/CLAUDE.md` (Body measures) and the
Measures `CLAUDE.md`.
