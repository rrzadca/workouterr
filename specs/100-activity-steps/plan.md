---
spec: spec.md
status: approved
---

# Plan: 100. Activities on foot come with their number of steps

## Approach

One new nullable column, filled by both writers through one shared rule, and one more line on the card.

- **One rule, applied when storing.** `ActivitySteps.Of(sportType, value)` answers the steps to keep: a whole number from 1 up,
  on a sport on foot, else null. Both writers call it, so the card, the export and later readers never see a gym training's 18
  steps. Rejected: filtering when reading, which every reader would have to repeat, and which stores numbers nobody should see.
- **One list of sports on foot.** The Progress page's chart already has it (`OnFootLines` in `DistanceChartEndpoints`). It moves to
  `Features/Activities/OnFootSports`, which both use. Rejected: the activities asking the chart's endpoints, as the chart
  depends on the activities, not the other way round.
- **Reading an odd value.** In the archive, steps are an optional column, and a cell that doesn't parse gives null instead of
  refusing the row. In Garmin's answer the field is a `JsonElement?`, which takes any JSON value: with `decimal?`, a text there would
  throw and fail the whole sync before our code could look at it.
- **No backfill.** Both writers compare each stored row with what the source says and update what differs. So the next sync and
  the next import fill the old rows by themselves.

## Changes

**Database**

- `Activity.Steps`, `int?`. Migration `AddActivitySteps`: one nullable column, `steps integer`. Existing rows get null.

**API** (`api-change` skill), in `Features/`

- `Activities/OnFootSports` (new): the five sport types with their chart line, moved from `Progress/DistanceChartEndpoints`.
- `Activities/ActivitySteps` (new): the rule.
- `Activities/StravaArchiveLanguage`: the field `Steps` among the optional columns, "Total Steps" and "Całkowita liczba kroków".
- `Activities/StravaArchiveReader`: reads it after the ride's kind is known; `StravaArchiveRow.Steps`.
- `Activities/StravaArchiveImporter`: `Apply` copies it.
- `Garmin/GarminClient`: `GarminActivity.Steps`, a `JsonElement?`. `GarminActivityRow`: the number out of it, through the rule.
  `GarminActivitySync`: `Apply` copies it.
- `Activities/ActivityDetailsResponse` and `ActivityResponse` (the export): `Steps`, last and `= null`, so the document has it as
  optional. `ActivitySummaryResponse` doesn't change.
- `contracts/openapi/workouterr.json` and the generated client.

**Demo**

- `demo-template.json`: `steps` on the 23 runs and 15 walks, varied a little around one per 1 m and per 0.8 m.
  `DemoActivity.Steps`, optional; `DemoAccountBuilder` copies it and refuses a walk or a run without steps, and a ride with them.

**Web**

- `features/activities/activity-format.ts`: `steps` after `elapsedTime` in `activityValues`, through `formatWhole`, which already
  leaves out null and 0; a field missing from the answer counts as null.
- `en.json`, `pl.json`: the label ("Steps", "Kroki") and the text, the number alone.
- `legal/en.json`, `legal/pl.json`: the sentence from the spec. `legalVersion`: the day of the deploy.

**End-to-end**: the archive that `e2e/fixtures.ts` builds can also give an activity steps, and the test in
`history.spec.ts` that opens an imported activity also opens a walk and sees its steps.

**Docs**: the spec's Scope changes in `project-scope.md`; the notes of `Activities`, `Garmin` and `Demo`; `api/CLAUDE.md`, as it
names `OnFootLines`. `docs/design/README.md` lists no values of the card, so it stays.

Not touched: the domain, the server's configuration, the session screen, the charts' answers.

## Tests

The API's are under `api/tests/Workouterr.Api.Tests/Features/`, the web's under `web/projects/workouterr/src/app/features/`.

| Criterion | Test | Where |
| --------- | ---- | ----- |
| AC-1  | The walk, run and hike of both samples: 7016, 8898 and 16888 steps | `Activities/StravaArchiveReaderTests` |
| AC-2  | A file without the column, in each language; a row that ends before it | `Activities/StravaArchiveReaderTests` |
| AC-3  | Empty, `0`, `-5`, `8438.5`, `99999999999`, `abc`: a row without steps, the next row read | `Activities/StravaArchiveReaderTests` |
| AC-4  | The rule for every sport on foot, a ride, a gym training and no type; a gym row of an archive; a Garmin `strength_training` with 18 | `Activities/ActivityStepsTests` (new), `StravaArchiveReaderTests`, `Garmin/GarminActivitySyncTests` |
| AC-5  | A file without the column, then with it, then again: the second import updates 3, the third none, and neither adds or removes any | `Activities/StravaArchiveImportTests` |
| AC-6  | A walk with steps, then with an empty cell | `Activities/StravaArchiveImportTests` |
| AC-7  | A walk's steps stored, changed, then gone once it is a ride | `Garmin/GarminActivitySyncTests` |
| AC-8  | A walk synced without steps, then with them, 10 days later | `Garmin/GarminActivitySyncTests` |
| AC-9  | Missing, `null`, `0`, `-5`, `8438.5`, `99999999999`, `"abc"`: stored without steps, and the sync isn't marked failed | `Garmin/GarminActivitySyncTests` |
| AC-10 | The archive's walk without steps, then Garmin's with them, and the other way round | `Garmin/GarminActivitySyncTests`, `Activities/StravaArchiveImportTests` |
| AC-11 | The details with steps and with null; the export's three from the sample, and null on its ride | `Activities/ActivityEndpointTests`, `ExportEndpointTests` |
| AC-12 | "Steps: 8438" and "Kroki: 8438" after the elapsed time; null, 0 and no field; both answers pass the generated schema | `activities/activity-format.spec.ts`, `history/activity-card/activity-card.spec.ts` |
| AC-13 | The document's diff only adds, and `steps` isn't in `required` | `check-openapi.sh`, `check-api-client.sh`, and reading the diff |
| AC-14 | Every walk and run of the template has steps, no ride has; the built activities carry them | `DemoTemplateTests` |
| AC-15 | The sentence in both languages | `legal/legal-page.spec.ts` |
| AC-16 | A new walk against Garmin Connect | by hand, after the deploy |
| AC-17 | The three counts, with one read-only query on the server | by hand, after the deploy and the import |

The existing tests of the on-foot chart pass unchanged, which shows that moving the list changed nothing.

## Order of work

Each step starts with its failing tests and ends with the checks of the side it touches green.

1. **The rule**: `OnFootSports` moves, `ActivitySteps` (AC-4's unit part).
2. **The column**: `Activity.Steps` and the migration, read before going on.
3. **The archive**: the column, the reader, the import (AC-1 to 6, and AC-10 one way).
4. **Garmin**: the field, the row, the sync (AC-4, AC-7 to 9, and AC-10 the other way).
5. **The answers**: details and export, then the contract and the client (AC-11, AC-13).
6. **The demo** (AC-14).
7. **The card** and its texts (AC-12), and the end-to-end test.
8. **The privacy policy** and `legalVersion` (AC-15).
9. **Docs**, then every check of both sides once more and `npm run e2e` in full.

## Deploy and risks

- **When**: by 2027-01-04, so that the first sync still reads every Garmin activity stored since connecting. Later, the oldest
  keep no steps, unless one longer read is made.
- **Migration**: a nullable column without a default, so PostgreSQL doesn't rewrite the table. It runs before the new API starts,
  and the old API ignores the column: going back to the old images needs no change to the database.
- **During the deploy**: an open tab's older schema ignores the new field, and a new page that reaches the old API gets no
  `steps`, which is why the field is optional.
- **Consent**: the owner is asked again. `legalVersion` is set on the day of the merge: not 2026-12-26 (already used), nor more than
  a day ahead, which the API refuses, and then nobody gets past the consent page.
- **A silent gap**: an odd value is dropped without a word, so if Garmin renamed the field, new walks would just lack steps. Accepted:
  a missing line on a card is the only harm.
- **After the deploy**: sync Garmin, import the archive the owner already has (111 updated expected), then AC-16 and AC-17.
- **iPad checklist**: not due, as the session screen doesn't change.

## Tried before writing

- **The tolerant reading**, in a throwaway program with .NET 10: a `JsonElement?` field took a number, a fraction, a number too large, a
  text, an object, `true`, `null` and a missing field without an exception, and only `8438` and `8438.0` gave steps.
- **The samples** already have steps on their walk, run and hike, so they don't change.

## Open questions

None.
