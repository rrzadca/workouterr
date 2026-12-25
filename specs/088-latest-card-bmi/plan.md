---
spec: spec.md
status: approved
---

# Plan: 88. FTP first, BMI, body details in Settings

## Approach

Three nullable columns on the user's row hold the details, a new endpoint changes them, a pure rule works out the BMI, and
`GET /api/body` answers it. The "Latest" card then loses the measures' tiles and gets the BMI's.

- **An endpoint of its own changes the details**: `PATCH /api/settings/body-details`, where a missing field stays and null
  clears it. In `PATCH /api/settings` null means "leave it" (spec, Decisions), and one request must not read null in two
  ways. Rejected: a `PUT` of all three, which couldn't save one alone (AC-5); "clear" flags beside each field.
- **"Missing" is told from null** as on `ExerciseRequest.StravaExerciseType`: an `init` property whose setter runs only when
  the body has the field, and a `Has…` flag.
- **Read with the other settings**: `SettingsResponse` gets the three as optional fields. The export holds that type, so it
  has them without a change of its own.
- **The BMI is a domain rule**, `BmiRules`, with cases of its own. It takes the average that the overview answers, already
  rounded, so the tile's weight and BMI can't disagree. The range is read from the rounded BMI, for the same reason.
- **The overview also says whether there is a height** (`hasHeight`). Without a BMI the tile has two possible hints, and the
  page can't tell which from the BMI alone. Rejected: the height from the settings already loaded in the browser, which
  another device may have changed since.
- **The button on "Changes over time"** goes through a new slot in the header of the shared `ChartCard`, which stays unaware
  of what is in it. The other charts leave it empty.

## Changes

**Domain** (`domain-rule` skill)

- `contracts/domain-cases/bmi.json`: new. Input: `weightKg`, `heightCm`, either can be null; expected: null, or `value` and
  `range`.
- `Body/BmiRules.cs`: `BmiRules.Of(weightKg, heightCm)` → `Bmi(Value, Range)` or null. `BmiRange` on the wire:
  `UNDERWEIGHT`, `NORMAL_WEIGHT`, `OVERWEIGHT`, `OBESITY`. Worked out as weight × 10,000 / height², one division of exact
  decimals, then rounded.

**Database**

- `User`: `HeightCm` (`numeric(4,1)`), `Gender` (stored by name, like the theme) and `BirthYear` (`integer`), all nullable.
- Migration `AddBodyDetails`: three columns, empty for existing accounts. They go with the user's row on deletion.

**API** (`api-change` skill)

- `Features/Settings/`: `UpdateBodyDetails` and `UpdateBodyDetailsRequest`, answering `SettingsResponse`. Demos can use it.
  `Gender` on the wire: `WOMAN`, `MAN`; "Not given" is null.
- Limits, on the request: height 100–250 (`double` constants, or `Range` would round 99.9 up to 100) with one decimal;
  birth year from 1900. The latest year depends on the clock, so `Validate` checks it: the year of `LatestDate.OnEarth`
  minus 16. On December 31 that can already be the next year, as with a weight's date.
- `BodyOverviewResponse` gets two optional fields: `bmi` (`value`, `range`; null without one) and `hasHeight`.
- **Demo**: `bodyDetails` in `demo-template.json` (183, `MAN`, 1990), a `DemoBodyDetails` record on `DemoTemplate`, set on the
  user by `DemoAccountService` in the same transaction.
- The OpenAPI document and the web client are regenerated.

**Web, Measures** (`features/measures/`)

- `LatestCard`: the FTP, the weight, the BMI. `lastValues`, `LastValueView` and `noMeasuresClass` go. `columnsClass` is one
  column a tile; on a phone two columns, where the FTP, or a BMI without a weight beside it, takes both.
- `bmi-tile/`: new. With a BMI, and with a height but no weight, it is plain content. Without a height it is a link to
  `/settings`, not a button, as it opens a page. An API that doesn't answer `hasHeight` gives no tile.
- `LatestTile` is only `'weight' | 'ftp'`. `Measures.openEntries` takes the kind of entry and what to focus on closing.
- `ChangesCard`: `hasMeasures`, an output for the button, and `focusEntriesButton()`, which says whether the button was there;
  if not, the page puts the focus on "Add measures".
- `ChartCard`: the slot in its header. On a phone the button has a line of its own.
- `formatAverage` also writes the BMI: always one decimal.

**Web, Settings** (`features/settings/`)

- `body-details-card/`: new, under `PreferencesCard`, for demos too. One signal form: height, gender (a radio group), year of
  birth. Save sends all three as shown, an empty one as null. It follows the three saved values alone, so changing the
  language doesn't drop what is being typed.
- `AccountSettingsService.updateBodyDetails()`: keeps the settings the API answers with.
- Height and the earliest year are checked with the generated schema, the latest year against the device's date. If the API
  still refuses one, the error shows on its field (`isFieldRejected`).

**Web, texts**

- `en.json`, `pl.json`: the card's texts, the four descriptions, the hints, the button. `measures.body.none` goes.
- `legal/en.json`, `legal/pl.json`: the item from the spec. `legalVersion`: the day of the deploy.

**Docs**: the spec's Scope changes in `project-scope.md`; `docs/design/README.md`; `api/CLAUDE.md` (Domain list, Body measures,
settings); the `CLAUDE.md` of Demo, Measures, Settings and Charts.

Not touched: server configuration, `sets.csv`, the export's format version, the session screen.

## Tests

API tests are in `api/tests/Workouterr.Api.Tests/Features/`, web unit tests under `web/projects/workouterr/src/app/features/`.

| Criterion    | Test                                                                                   | Where |
| ------------ | -------------------------------------------------------------------------------------- | ----- |
| AC-1, 2, 27  | A case per row of the worked example, per missing value and per edge of a range         | `bmi.json`, run by a new `BmiTests` |
| AC-3         | Several weights in the week; none this week                                             | `BodyEndpointTests` |
| AC-4         | A weight added, then deleted; the height changed, then cleared; a second user with both | `BodyEndpointTests` |
| AC-5, 7      | All three saved and read again; each alone; each cleared alone                          | new `BodyDetailsTests` |
| AC-6         | Each limit from both sides; an unknown gender; nothing stored after a refusal           | `BodyDetailsTests` |
| AC-6         | The latest year on a fixed clock, before and after 10:00 UTC on December 31             | `BodyDetailsTests` |
| AC-8         | `PATCH /api/settings` with a theme, and with every old field null                       | `BodyDetailsTests` |
| AC-9         | Two users; logged out: 401                                                              | `BodyDetailsTests` |
| AC-10        | The export with and without details; the deletion test's account gets details            | `ExportEndpointTests`, `AccountDeletionTests` |
| AC-11        | Saved and refused values, matched as whole words, as an ID can hold the same digits     | `BodyDetailsTests` |
| AC-12        | The document's diff only adds; answers without the new fields pass the schemas          | `check-openapi.sh`, `measures.spec.ts`, `settings.spec.ts` |
| AC-13        | The tiles' order with and without an FTP, with and without measures                     | `measures.spec.ts` |
| AC-14, 15    | Each state of the tile, the four ranges, both languages, "25.0", an earlier week        | new `bmi-tile.spec.ts`, `measures.spec.ts` |
| AC-16        | The buttons' order                                                                      | `latest-card.spec.ts` |
| AC-17        | Rows, equal widths and nothing cut, with and without an FTP, both ways up and a phone   | `e2e/measures.spec.ts` |
| AC-18        | The button with a failed chart, an empty period, no measures                            | `changes-card.spec.ts`, `measures.spec.ts` |
| AC-19        | A delete refreshes the list and the chart; the focus afterwards, by tap and by keyboard | `measures.spec.ts`, `e2e/measures.spec.ts` |
| AC-20 to 22  | Stored and empty values, a comma, each limit, clearing, a failed save                   | new `body-details-card.spec.ts` |
| AC-23        | The card in a demo's Settings; a demo saves its details                                 | `settings.spec.ts`, `DemoAccountTests` |
| AC-24        | The policy's new item in both languages                                                 | `legal-page.spec.ts` |
| AC-24        | `legalVersion` is the day of the deploy                                                 | by hand, before the merge |
| AC-25        | The template's details pass the request's limits; a weight and so a BMI for a demo made on each weekday; a real demo's overview | `DemoTemplateTests`, `DemoAccountTests` |
| AC-26        | The whole flow, per language and theme, on both sizes                                   | `e2e/measures.spec.ts` |

`e2e/demo.spec.ts` counts six tiles today; it will expect three, in the new order.

## Order of work

Each step starts with its failing tests and ends with the checks of the side it touches green. A step that changes a screen
also changes the end-to-end tests of that screen.

1. **The rule**: the cases, `BmiTests`, `BmiRules`.
2. **The details in the API**: columns, migration, endpoint, settings answer, export and deletion tests; the document and
   client regenerated.
3. **The BMI in the overview**, and the demo's details; regenerated again.
4. **The Settings card.**
5. **The button on "Changes over time"**: before the tiles go, so that an entry can be deleted at every step.
6. **The "Latest" card**: the new tiles and order, the measures' tiles out.
7. **Whole flow**: AC-26.
8. **Privacy policy** and `legalVersion`.
9. **Docs**: scope and notes. Then every check of both sides, the contract scripts and `npm run e2e` in full.

## Deploy and risks

- **Migration**: three empty columns, added before the new API starts. The old API runs with them, so a rollback needs no
  migration back.
- **During the deploy**, a new page on the old API has no BMI tile, and saving the details fails with a message. Both work
  once the new API is up.
- **Consent**: every account is asked once after the deploy. `legalVersion` must be the day of the merge, as merging deploys;
  the API refuses a date more than a day ahead. The build sets that day's date, and it is checked again before the merge.
- **Accounts**: the spec's Q10 holds only while the owner's is the only real account. Check that before the merge too.
- **By eye, by the owner**: the tiles and the new card in both themes on the iPad.
- **iPad checklist**: not due, as the session screen doesn't change.

## Decisions

Approved with this plan (2026-12-25):

- **The age limit of 16 is written twice**, in the API's request and in the browser. The rule is that limits live once, but
  the OpenAPI document can't express one that moves with the date. "No later than today" on a weight's date is handled the
  same way. The API stays the one that decides.
- **Without a weight, the sentence about it stands above the tiles**, in a row of its own. In the weight's place, between the
  FTP and the BMI, it would split them into two rows.

## Open questions

None.
