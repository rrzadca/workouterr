---
spec: spec.md
status: approved
---

# Plan: 105. BMI tile opens its ranges

## Approach

The API adds one object of three weights to the BMI it already sends; the browser formats them, and the BMI's tile becomes the
button the other two already are.

- **The normal weights are worked out backwards from the rounded BMI.** A BMI shows as 18.5 from 18.45, and as 25.0 from 24.95. For
  each of the two edges, `edge × height² ÷ 10,000` is the exact weight where it begins, rounded **up** to 0.1 kg: the first
  weight on or past the edge. The first is the lightest normal weight; the second is the first overweight one, so the heaviest
  normal weight is 0.1 kg less. Rounding down the upper edge instead would be wrong when it is itself a weight with one decimal
  (99.8 kg at 200 cm, which is already 25.0). Dividing by 10,000 is exact in `decimal`, so nothing is lost on the way.
  Checked for this plan with a script over all 1,501 heights from 100.0 to 250.0 cm, and against every row of the worked example.
- **One optional object, not three optional fields**: `bmi.normalWeight` with `lightestKg`, `heaviestKg` and `distanceKg`. An answer
  has all three or none, so the dialog checks one thing (AC-11).
- **The distance has no sign.** It is 0 in the normal range, and the range says the direction: underweight is to gain, overweight and
  obesity are to lose. Rejected: a signed number, whose sign the browser would have to take off again to write it.
- **`BmiTile` uses `LatestTileButton`** instead of copying its look. It keeps its own link and its own plain tile for the two missing
  values.
- **The dialog gets finished texts and no signal.** `EntriesDialog` follows the page through a signal; this one keeps what it opened
  with (Q6), so the page hands it a plain object, built at the tap.
- **The numbers of the ranges are a constant in the web app**, written in the language on screen. A test holds them against the
  shared domain cases (AC-12). Rejected: sending the limits in every answer, for four numbers that don't change.

## Changes

**Domain** (`domain-rule` skill)

- `contracts/domain-cases/bmi.json`: `normalWeight` in the 12 cases that expect a BMI; seven new cases, the rows of the worked example
  not there yet (55.0, 58.7, 58.8, 79.4, 79.5 and 100.0 kg at 178.5 cm, 73.8 kg at 200 cm); the file's description says what the field is.
- `BmiRules.cs`: `NormalWeight(LightestKg, HeaviestKg, DistanceKg)`, a new part of `Bmi`. The limits 18.5 and 25 become constants, used by
  both `RangeOf` and the weights, so they can't disagree.

**API** (`api-change` skill)

- `BodyContracts.cs`: `NormalWeightResponse`, and `BmiResponse.NormalWeight`, last and optional (`= null`). `BodyEndpoints.cs` doesn't change:
  `BmiResponse.From` carries it.
- `contracts/openapi/workouterr.json` and `web/projects/api-client`: regenerated.

**Web** (under `web/projects/workouterr/src/app/features/measures/`)

- `latest-card/latest-tile.ts`: `EntriesTile` (`'ftp' | 'weight'`), what `entryKindOf` takes from now on, and `LatestTile`, which adds `'bmi'`, for
  the tile's name and the focus. So the compiler refuses to look for a list of BMIs.
- `latest-tile-button/`: an input `detailKind`, `'number'` by default. `'words'` is in the text font and may wrap, as the BMI's range is
  today.
- `bmi-tile/`: with a value, `LatestTileButton`, and an output `tapped`. The other two states stay.
- `latest-card/`: an output `bmiTapped`, beside `tileTapped`. `focusTile('bmi')` finds the button; when it is gone by then, the focus goes to
  "Add weight".
- `bmi-dialog/` (new): `BmiDialog`, size `md`. The title, the BMI with its range, the average with its week, the distance, the normal
  weights, the four ranges as a list, the note, Close. The user's range has an accent border and the words "Your range".
- `bmi-dialog/bmi-ranges.ts` (new): the four ranges in order, each with the lowest and highest BMI it shows.
- `measures.ts`: `openBmi()` builds the dialog's texts from the last overview, opens it, and on closing puts the focus on the tile.
- `public/i18n/en.json`, `pl.json`, under `measures.bmi`: the spec's texts, "Your BMI" / "Twoje BMI", "Your range" / "Twój zakres". Close
  is the page's `measures.close`.

**The focus when it opens.** A dialog focuses its first control by default, here Close, at the bottom. On a phone the dialog may be higher
than the screen, and would then open scrolled to its end, with the BMI out of sight. So its title takes the focus
(`tabindex="-1"` and `cdkFocusInitial`). A screen reader starts at the top too.

**End-to-end**

- `measures.spec.ts`: the test that types the height in Settings already has 82.3 kg, 178.5 cm, both languages, themes and sizes. It goes
  on to open the dialog.
- `control-sizes.spec.ts`: the new dialog, as `web/CLAUDE.md` asks of every one.

**Docs**: `project-scope.md` (the spec's Scope changes); `docs/design/README.md`; `api/CLAUDE.md` (the rule's answer, Body measures); the
Measures `CLAUDE.md` (the tile, the dialog that doesn't follow the page); `contracts/README.md` (a web test also reads `bmi.json`).

No migration, no configuration and nothing on the server.

## Tests

| Criterion | Test                                                                                                        | Where                                                    |
| --------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| AC-1      | the seven new cases, and the field in the 12 there are                                                      | `bmi.json`, `BmiTests`                                   |
| AC-2      | the three cases with a value missing: they expect no BMI at all, so nothing in it                           | `bmi.json`, `BmiTests`                                   |
| AC-3      | new: every height from 100.0 to 250.0 cm; both edges are normal, 0.1 kg further out isn't                   | `BmiTests`                                               |
| AC-4      | "follows the weights and the height" and "of the shown week's average", with the three weights              | `BodyEndpointTests`                                      |
| AC-5      | new: `normalWeight` is in the document and not required; the client's schema takes an answer without it     | `OpenApiDocumentTests`, `measures.spec.ts`               |
| AC-6      | a button that opens a dialog, with the arrow, named by what it says; the tap reaches the page               | `bmi-tile.spec.ts`, `latest-card.spec.ts`                |
| AC-7      | "leads to Settings without a height", "asks for a weight without one" (there already, unchanged)            | `bmi-tile.spec.ts`                                       |
| AC-8      | new: each of the four ranges; the list whole, one marked, in words                                          | `bmi-dialog.spec.ts`                                     |
| AC-9      | new: to gain, to lose, neither; the normal weights in all three                                             | `bmi-dialog.spec.ts`, `measures.spec.ts`                 |
| AC-10     | new: the dialog opened with a past week's average                                                           | `measures.spec.ts`                                       |
| AC-11     | new: an answer without `normalWeight`                                                                       | `measures.spec.ts`                                       |
| AC-12     | new: every case with a BMI fits the numbers of its own range, and of no other                               | `bmi-ranges.spec.ts`                                     |
| AC-13     | new: the whole dialog in Polish                                                                             | `measures.spec.ts`                                       |
| AC-14     | new: closed with Close and with Escape                                                                      | `measures.spec.ts`, `e2e/measures.spec.ts`               |
| AC-15     | the height's test goes on into the dialog: its texts, its title in view, no sideways scroll                 | `e2e/measures.spec.ts`                                   |
| AC-16     | "the card holds its values and buttons without cutting or breaking them" (there already)                    | `e2e/measures.spec.ts`                                   |

- **AC-3 is a guard over the formula**, not over examples: the cases have two heights, the test all of them. It asks `BmiRules.Of` for
  the BMI of the weights it gave, so the two directions check each other.
- **AC-12 works** because the cases already have a BMI at both sides of each limit: 18.4 and 18.5, 24.9 and 25.0, 29.9 and 30.0.
- **Tests that expect the old tile** change: `bmi-tile.spec.ts` ("has nothing to tap") and `latest-card.spec.ts` (which tiles say they were
  tapped).

By hand, for AC-4: 82.3 kg at 180 cm is 1.5 kg above 59.8–80.8; the average 80.3 kg is normal there, and at 178.5 cm 0.9 kg above
58.8–79.4; 82.3 kg at 178.5 cm is 2.9 kg above.

## Order of work

1. **Domain.** The new part of `Bmi` with zeros in it, so the cases fail for their numbers and not because the file can't be read; the
   cases and the test over every height, seen failing; the rule. `dotnet test --project tests/Workouterr.Domain.Tests`.
2. **API.** The tests, then the field; the contract and the client regenerated. `dotnet test`, and the web's lint, build and tests, as
   nothing uses the field yet.
3. **The dialog**, with its ranges and texts, tested alone. Nothing opens it yet.
4. **The tile and the page**: the button, the tap, the focus. The feature works from here.
5. **End-to-end**, `npm run e2e`.
6. **The scope and the notes**, then every check of both sides once more, with `check-openapi.sh` and `check-api-client.sh`.

## Deploy and risks

- **Old and new at once.** An open tab's zod schema drops a field it doesn't know. A new page with the old API gets no `normalWeight` and
  shows the ranges alone (AC-11). So the order of the containers doesn't matter, and a rollback needs nothing.
- **The dialog's height on a phone.** It probably scrolls at 667 px. That is fine, as long as it opens at the top; the end-to-end test
  checks it.
- **By hand at the build**: the look in both themes, above all the marked range in the dark one. The tests don't tap in Safari on a real
  iPad, where the focus behaves differently. The session screen doesn't change, so `/ipad-check` isn't due.

## Small choices

Not in the spec; approved with this plan unless the owner says otherwise:

- The object is called `normalWeight` and its distance has no sign.
- The dialog opens with the focus on its title, not on Close.
- "Your range" is "Twój zakres" in Polish.
- If the tile is gone when the dialog closes (the height was cleared on another device), the focus goes to "Add weight".
