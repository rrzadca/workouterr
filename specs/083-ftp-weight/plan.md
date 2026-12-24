---
spec: spec.md
status: approved
---

# Plan: 83. Weight in the FTP form

## Approach

- **The date is the only link between a result and its weighing**, as the spec wants: no new column, no migration. Every
  rule below asks "which weighings have this date", which the index on user and date already serves.
- **The domain rule gets simpler.** `FtpRules.Points` takes the weights in the order they were added and uses the last one
  of the result's date. The weeks and their averages go from it. The tile and the chart still share it, so they can't
  disagree.
- **Adding stays one request**, `POST /api/body/ftp`, with an optional `weightKg`. The API adds both entries before one
  `SaveChangesAsync`, which EF Core runs in one transaction: both rows or neither. Rejected: two requests from the form,
  as the second can fail alone.
- **The form asks for a date's weight with a small request of its own**, `GET /api/body/weights?date=`. Rejected: the
  dates' weights in the overview, which would load years of them for a form that is rarely opened.
- **The overview says which results go with each weighing**, so the confirmation opens at once, with nothing to load.
  Rejected: asking when Delete is tapped, which adds a wait and one more way to fail.
- **The delete sends the IDs of the results that the confirmation named**, `DELETE
  /api/body/weights/{id}?ftpResultIds=…`. The API deletes those alone, and only if the date has no weighing left. This
  keeps the spec's "a confirmation that didn't name the FTP never deletes one", also when another device added a result
  meanwhile. Rejected: a flag (`withFtp=true`), which would delete that result unseen; a body, which many clients and
  proxies drop from a DELETE.

### Checked before writing this

- **The repeated query parameter**, in a throwaway API on .NET 10: `Guid[]?` reads none, one or several IDs, answers 400
  to a value that isn't one, and the document doesn't mark it as required. Without the parameter it is an empty array,
  not null.
- **Angular 22.3's Signal Forms**, in its source: a field is `dirty` only after its control changed it, not when the code
  sets the value, and `reset(value)` sets a value and makes the field untouched and not dirty again. That is exactly the
  difference between a typed and a filled-in weight, so the form needs no memory of its own for it.
- **The demo's numbers**, from the template: 236 / 88.4, 244 / 87.2, 251 / 86.1 and 260 / 82.6 give 2.67, 2.80, 2.92 and
  3.15. The weighing 19 days ago is 82.6 kg. The three new ones are older than the twelve weeks and than the chart's 3
  months, so neither changes.

## Changes

**Domain** (through the `domain-rule` skill)

- `contracts/domain-cases/ftp-chart.json`: the description and the cases.
  - Stay: the first four (none, no weight, several dates, two results on one date) and the half that rounds up.
  - New: the weight as entered, with two decimals; two weighings on the date, the later one lighter, and heavier;
    weighings only on the day before, the day after and in the same week; each result with its own date's weight; the
    spec's worked example.
  - Go: the week's average, the week's edges, the earlier week, the later weeks.
- `FtpRules.Points`: the last weight per date in a dictionary, instead of the list of weeks. `BodyWeek` stays: the average
  and "Changes over time" use it.

**API** (through the `api-change` skill), in `Features/Body/`

- `AddFtpResultRequest.WeightKg`: optional, with the limits and the decimals of `AddBodyWeightRequest`, by its constants, so
  they still live once.
- `AddFtpResult`: with a weight, reads the date's weighing added last; if its weight differs, or there is none, adds a
  `BodyWeight` with the same date and `AddedAt`. The answer stays the FTP result.
- `GET /api/body/weights?date=` (`GetBodyWeightOfDate`): `{ "weightKg": 82.1 }`, or null when the date has none. 200 both
  times: a date without a weighing is a normal answer, not an error.
- `BodyOverviewResponse.recentWeights` holds a new type, `RecentBodyWeightResponse`: today's three fields and
  `ftpResults`, optional in the document. It lists the results of the date when this is its only weighing, in the order
  they were added, else it is empty. A type of its own, because `BodyWeightResponse` is also in the export, which stays as
  it is. Whether it is the only one is asked of the database: the other one may not be among the last five.
- `DeleteBodyWeight` takes `ftpResultIds`. In one transaction it deletes the weighing, then the named results of the same
  user and date if no weighing is left on it. Both are `ExecuteDelete`; the second has the condition in its own SQL.
- `FtpEndpoints`: one query gives the weights of a list of dates, in the order they were added, for the tile (one date) and
  the chart (its results' dates). `FindLatestAsync` no longer reads a week, nor the chart the whole history of weights.

**Demo**

- `demo-template.json`: 88.4, 87.2 and 86.1 kg, 340, 230 and 110 days ago, first in the list, as it runs from the oldest;
  the latest result 19 days ago instead of 20. No code changes.

**Web**, in `features/measures/`

- `body-api.ts`: `delete` takes the results' IDs, sent only when there are some.
- `add-ftp-dialog/`:
  - The weight's field, its hint and its message; the schema is the new request's own field. The request always has the
    weight.
  - An `httpResource` keyed on the form's date, idle for a missing or later date. A new date cancels the request before
    it, so the weight is always the last date's.
  - One `effect` fills the field from it, or empties it while there is no answer or no weight, unless the user's own text
    is in it (`dirty` and not empty). It uses `reset(value)`, so a filled-in weight never counts as typed.
  - So a filled-in weight goes as soon as the date changes, not when the answer comes. Otherwise a quick Save would store
    the other day's weight.
  - Cancel asks when the FTP or the date changed, or when the weight is the user's own.
- `measures.ts`, `entries-dialog/`, `delete-entry-dialog/`: `EntryView` carries the results that go too, with their IDs and
  their texts ("265 W"); the confirmation picks its text by their number. An overview without the field gives none.
- `en.json`, `pl.json`: the hint, and the confirmation with FTP results as a plural key (`pluralKey`): `one` is the spec's
  text for one, and every other form of the language its text for more.

**End-to-end**: `measures.spec.ts`, the FTP test, rewritten for the form with a weight. `demo.spec.ts`: the tile's exact 3.15.

**Docs**: the spec's scope changes in `project-scope.md`; the notes in `api/CLAUDE.md` (Body measures; the line on
`FtpRules`), and the Demo and Measures files. Nothing on the server.

## Tests

Each is written first and seen failing.

| Criterion | Test                                                                                                  | Where                                              |
| --------- | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| AC-1 to 3 | the new cases above                                                                                   | `ftp-chart.json`, `FtpChartTests`                  |
| AC-4      | the worked example through the database; a weighing added, then deleted; another user's               | `FtpEndpointTests`                                 |
| AC-5      | both entries in the overview, the average and both charts                                             | `FtpEndpointTests`                                 |
| AC-6      | 49 W; 19.99, 400.01 and 82.355 kg; a later date: 400 with the field's name, and no row in either table | `FtpEndpointTests`                                 |
| AC-7      | the same weight; 82.0 then 82.4 on the date and 82.0 sent; another date's; another user's             | `FtpEndpointTests`                                 |
| AC-8      | no `weightKg`, and null                                                                               | `FtpEndpointTests`                                 |
| AC-9      | the document's diff is additive; an overview without `ftpResults` parses, and its delete warns of none | `check-openapi.sh`, `measures.spec.ts`             |
| AC-10     | empty, 19.99, 400.01, 82.355; "82,1" and "82.1"; a failed save keeps all three                        | `add-ftp-dialog.spec.ts`                           |
| AC-11     | today's, another date's, "82,1" in Polish, a date without one; the endpoint, of two and of two users  | `add-ftp-dialog.spec.ts`, `BodyEndpointTests`      |
| AC-12     | typed, then another date; typed before the answer; typed and emptied; two dates in a row              | `add-ftp-dialog.spec.ts`                           |
| AC-13     | Cancel with a filled-in weight, and with a typed one                                                  | `add-ftp-dialog.spec.ts`                           |
| AC-14     | one and two results; another weighing left; IDs of another date's and another user's results; an unnamed result stays | `BodyEndpointTests`                |
| AC-15     | a delete without IDs                                                                                  | `BodyEndpointTests`                                |
| AC-16     | the overview's `ftpResults`, also with the date's other weighing outside the last five                | `BodyEndpointTests`                                |
|           | the texts for none, one and two in both languages; the IDs sent; Cancel; what is asked for again      | `entries-dialog.spec.ts`, `measures.spec.ts`       |
| AC-17     | the weighing after the result's delete                                                                | `FtpEndpointTests`                                 |
| AC-18     | a weighing on each result's date; the four W/kg, in both languages; three weights a week              | `DemoTemplateTests`, `DemoAccountTests`            |
| AC-19     | the whole flow, twice, by language and theme, on the iPad and a phone                                 | `e2e/measures.spec.ts`                             |
| AC-20     | the look-up fails: an empty field, no message, and a typed weight is saved                            | `add-ftp-dialog.spec.ts`                           |

**Tests that change what they expect**, because the behaviour does:

- `FtpEndpointTests`: the two of task 78 on the test's week and the earlier one become AC-4's.
- `DemoTemplateTests` (36 weights become 39) and `DemoAccountTests` (20 days become 19, the range of the W/kg its exact
  value).
- `add-ftp-dialog.spec.ts` and the "Add FTP" test of `measures.spec.ts`: opening the form now makes a request. The harnesses
  wait until it is answered, so a test that types before the answer writes to the input itself.

## Order of work

Each step ends with every check of the side it touches passing.

1. **The demo's weighings** (part of AC-18). First, so that no demo loses its W/kg in step 2.
2. **The rule and its queries** (AC-1 to 4, the rest of AC-18). Together: the cases need the new order, which the queries
   give.
3. **The API**: the weight in the request, the look-up, the overview, the delete; the client regenerated (AC-5 to 9, 14, 15,
   17).
4. **The form** (AC-10 to 13, 20), with the end-to-end test's adding part, as it can't save without a weight any more.
5. **The confirmation** (AC-16), with the rest of the end-to-end test (AC-19).
6. **The scope and the notes**, then every check of both sides and `npm run e2e`.

## Deploy and risks

- **Old results lose their W/kg with the deploy**, unless their date has a weighing. Expected; the owner deletes them and
  adds them again with weights. Nothing stored changes, so going back to the old images brings the old W/kg back.
- **Old tabs** keep working: a result without a weight, and a delete of the weighing alone.
- **A new tab that meets the old API** in the seconds of the deploy: the weight isn't looked up, and a result is saved
  without its weighing, as the old API ignores the field. "Add weight" for that date repairs it.
- **Two devices at the same moment**: if each deletes one of a date's two weighings, each still sees the other's, and the
  result can stay without a W/kg. It can be deleted by hand. Accepted: a lock per user isn't worth it for this.
- **No migration, no configuration**, and the privacy policy's date stays.
- **By eye, by the owner**: the form with its three fields and two hints on the iPad with the keyboard open.
- **The session screen isn't touched**, so `/ipad-check` isn't due.

## Decisions

- 2026-12-24 (from the spec's "never deletes one"): the delete names the results by ID, not with a flag.
- 2026-12-24 (from Q1): a filled-in weight is emptied when the date changes, before the new date's answer.

## Open questions

None.
