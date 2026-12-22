---
spec: spec.md
status: draft
---

# Plan: 71. Weight and body measures

## Approach

- **Two tables, one feature.** `Features/Body/` in the API holds two kinds of entry: `BodyWeight` (a date and a weight)
  and `BodyMeasures` (a date and up to four measures). One table for both would have a weight or four measures empty in
  every row, and rules that depend on which.
- **One read for the whole page.** `GET /api/body?today=2026-12-22` answers the week's average, the last measures and
  both lists. The page has one loading state and one failure. After an entry is added or deleted it asks again, so the
  average is always the API's and the browser never computes one.
- **The browser sends its date, not a week.** The API can't know the device's date. From `today` it works out the Monday
  itself, which it needs anyway to find an earlier week, and there is no "not a Monday" to refuse.
- **Two queries and a small calculation**, not `AVG` in SQL: the API reads the weights of the shown week and the one
  before, and works out the average in C# `decimal`. The rounding is then in one visible place.
- **The calculation stays in the feature**, in a pure class (`BodyWeightWeek`), tested through the API as the spec asks.
  Rejected: `Workouterr.Domain` with a file of shared cases. Those serve the training rules, some shared with the
  browser; this is a sum, a division and a rounding that only one endpoint uses.
- **Each entry stores when it was added**, besides its date. The spec orders by it twice: the last five added, and two
  entries on the same date.

## Changes

**Database** (migration `AddBodyEntries`, only adds)

| Table           | Columns                                                                                                     |
| --------------- | ----------------------------------------------------------------------------------------------------------- |
| `body_weights`  | `id`, `user_id`, `date` (`date`), `weight_kg` `numeric(5,2)`, `added_at` (`timestamptz`)                    |
| `body_measures` | `id`, `user_id`, `date`, `neck_cm`, `arm_cm`, `waist_cm`, `leg_cm` `numeric(4,1)`, all nullable, `added_at` |

Both cascade from the user, with an index on the user and the date. Existing rows are untouched.

**API** (`Features/Body/`, tag `Body`, login needed; through the `api-change` skill)

| Endpoint                         | Name                 | Answers                                           |
| -------------------------------- | -------------------- | ------------------------------------------------- |
| `GET /api/body?today=`           | `GetBodyOverview`    | the four parts below                              |
| `POST /api/body/weights`         | `AddBodyWeight`      | 201 with the entry and its ID, or 400             |
| `DELETE /api/body/weights/{id}`  | `DeleteBodyWeight`   | 204, or 404 for a missing entry or another user's |
| `POST /api/body/measures`        | `AddBodyMeasures`    | 201 with the entry and its ID, or 400             |
| `DELETE /api/body/measures/{id}` | `DeleteBodyMeasures` | 204, or 404                                       |

- The overview:
  - `weightWeek`: `from`, `to`, `averageKg`, `entryCount`, `changeKg` (null when the week before has no weight). The
    whole part is null when there is no weight.
  - `lastMeasures`: for each of the four, its value and date, or null.
  - `recentWeights`, `recentMeasures`: the last five added.
- **Shown week**: the week of the latest weight dated up to the Sunday of `today`'s week. That covers both "this week"
  and "the last week that has one" with a single rule.
- **Rounding**: `Math.Round(sum / count, 1, MidpointRounding.AwayFromZero)`. `changeKg` subtracts two rounded averages,
  so it always matches what the page shows.
- **Last measures**: read from all the user's measures in one query, which also gives the last five. At one entry a week
  that is about 50 small rows a year.
- **Limits**: on the request types (`Range`, `DecimalPlaces`), so the browser's schema gets them. "At least one measure"
  is in `Validate`, as it concerns four fields.
- **A missing weight**: our usual required field answers 400 without naming the field. AC-2 wants the name, so
  `weightKg` is a nullable field with `[Required]`.
- **Latest date**: the date it is now at UTC+14, the furthest time zone (`TimeProvider`), checked in the endpoint like
  the terms' version.
- **Odd dates**: the week's edges stop at the first and last date .NET can hold, so year 1 or 9999 can't cause a 500.
- **Demos** can use every endpoint, so the group doesn't have the filter that refuses them.

**API: existing code**

- `DataExport`: two optional lists, `bodyWeights` and `bodyMeasures`, by date, then by when they were added.
- Demo: `demo-template.json` gets the spec's two tables, `DemoAccountBuilder` dates them on the visitor's clock, and
  `DemoAccountService` stores them. Each gets an `added_at` on its own day, so the lists come out in order.

**Web**

- `features/measures/`: `Measures` (the page), `body-api.ts`, and three dialogs in their own subfolders:
  `add-weight-dialog`, `add-measures-dialog`, `delete-entry-dialog` (one for both kinds).
- Route `/measures`; sidebar link under Progress with a new `ruler` icon; texts in `en.json` and `pl.json`.
- `week.ts`: the parts both pages need (`dayMs`, `mondayOf`, `weekTitle`) move, with their tests, to
  `core/utils/week.ts`. The week card behaves as before.
- The page reads the date again when it is shown again (`visibilitychange`), as the week card does. A new date is a new
  `today`, so the resource asks again by itself.
- Forms: as in the exercise dialog, the typed text is checked with the generated request schema (`sentAs`,
  `parseDecimal`). An empty measure is valid and left out. The date is a native `<input type="date">` with `max`, the
  same stand-in as in the history (rrzadca/radinf-ui#43), and the form also refuses a later date itself, since `max`
  doesn't stop typing.
- Averages and differences always show one decimal ("82.0"); an entry shows what was typed. Two equal averages read "the
  same as the week before" (the spec doesn't name this case).
- Deleting an entry already deleted on another device (404) counts as deleted.

**Legal texts**: the spec's approved wording in `legal/{en,pl}.json` and `{en,pl}.json`, and `legalVersion`.
`legal-page.spec.ts` has today's date written out in two languages; it will work the date out from `legalVersion`, so
the last step before the merge changes one line only.

**End-to-end**: a new `measures.spec.ts`.

**Docs**: the spec's scope changes in `project-scope.md`; a Body entry in `api/CLAUDE.md` and a Measures entry in
`web/CLAUDE.md`; the export and demo notes. No change on the server.

## Tests

Each is written first and seen failing. New API tests go in `Features/BodyEndpointTests.cs` unless another file is named.

| Criterion  | Test                                                                                                | Where                                             |
| ---------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| AC-1       | `82.35` added, read back from the database as `82.35m`                                              | `BodyEndpointTests`                               |
| AC-2       | theory: 20 and 400 pass; 19.99, 400.01, 82.355 and missing are 400 on `WeightKg`, no row            | `BodyEndpointTests`                               |
| AC-3       | theory: all four, each one alone; none, 9.9, 250.1, 36.55                                           | `BodyEndpointTests`                               |
| AC-4       | clock at 09:59 and 10:00 UTC, when the date changes at UTC+14; both kinds                           | `BodyEndpointTests`                               |
| AC-5, 7, 8 | one weight; several; 82.20 and 82.30 give 82.3; two on one day                                      | `BodyEndpointTests`                               |
| AC-6       | Sunday before, Monday, Sunday, Monday after                                                         | `BodyEndpointTests`                               |
| AC-9, 10   | an earlier week with its dates; no weight at all; a difference, and none after a gap                | `BodyEndpointTests`                               |
| AC-11, 12  | last value of each across entries, same date; six entries, one dated back                           | `BodyEndpointTests`                               |
| AC-13      | a delete changes the average and the last value                                                     | `BodyEndpointTests`                               |
| AC-14      | two users; another's delete is 404 and keeps the row; 401 on all five endpoints                     | `BodyEndpointTests`                               |
| AC-15      | both lists, oldest first, format 1                                                                  | `ExportEndpointTests`                             |
| AC-16      | both tables counted before and after                                                                | `AccountDeletionTests`                            |
| AC-17      | distinctive values added, refused and deleted appear in no log line                                 | `BodyEndpointTests`                               |
| AC-18      | the template's values, both languages; three weights in every full week, for all 7 weekdays; limits | `DemoTemplateTests`, `DemoAccountTests`           |
| AC-19      | the job deletes both kinds                                                                          | `ExpiredDemoUsersJobTests`                        |
| AC-20, 21  | the page with entries, an earlier week, no entries, a failed load                                   | `measures.spec.ts`                                |
| AC-22, 24  | `82,4` and `82.4` sent as `82.4`; out of limits; a failed save keeps the text                       | `add-weight-dialog.spec.ts`                       |
| AC-23, 24  | one value, a comma, empty ones left out, none refused; out of limits; a failed save                 | `add-measures-dialog.spec.ts`                     |
| AC-25, 26  | delete confirmed and cancelled; a new week on `visibilitychange`                                    | `measures.spec.ts`                                |
| AC-27      | the link, its name and its tooltip when narrow                                                      | `shell.spec.ts`                                   |
| AC-28      | both policies name body measures; the checkbox does; 2026-12-22 is asked again                      | `legal-page`, `consent`, `consent-due` specs      |
| AC-29      | English and light; Polish and dark, with commas                                                     | `e2e/measures.spec.ts`, landscape and portrait    |
| AC-30      | by eye on the iPad, both themes, both ways up                                                       | manual, after the deploy                          |
| AC-31      | the contract's diff only adds; every check passes                                                   | `check-openapi.sh`, `check-api-client.sh`, checks |

## Order of work

Each step ends with every check passing. A step that changes the contract also regenerates the client.

1. **Store and delete**: entities, migration, the two POSTs and DELETEs (AC-1 to 4, 14, 16). `AccountDeletionTests` fails
   as soon as the tables exist, so they are counted here.
2. **The overview**: `BodyWeightWeek` and `GET /api/body` (AC-5 to 13).
3. **Around it**: export, demo, expiry job, logs (AC-15, 17, 18, 19).
4. **The page**: shared week helpers moved first, then the route, link and page (AC-20, 21, 26, 27).
5. **The dialogs**: weight, measures, delete (AC-22 to 25).
6. **Legal texts and consent** (AC-28), with `legalVersion` at `2026-12-23` for now.
7. **Whole flow**: the end-to-end tests, the scope and the notes, then every check of both sides (AC-29, 31).
8. **After your approval, on the day of the merge**: `legalVersion` set to that day, then the merge, which deploys.

## Deploy and risks

- **The consent date (step 8).** It must be the deploy's day and later than `2026-12-22`. The API refuses a date after
  tomorrow (UTC), and then nobody could accept and get in, so it can't be set far ahead. If the merge slips by days, set
  it again.
- **Only your account exists.** Q10 skipped the 14-day notice because of that. Check the number of non-demo users on the
  server just before the merge; with another one, we decide again.
- **Migration**: adds two empty tables and locks nothing in use. The running API ignores them, so going back to the old
  images needs no database step. Entries added in between stay stored.
- **Old tabs**: nothing they use changes. They ask for the new consent at their next load.
- **A save whose answer is lost** (a dropped connection) shows an error though the entry was stored; saving again adds a
  second one, and both count. The last five entries show it, with Delete. Preventing it would take an ID made by the
  browser, as sessions have; not worth it for a form this small.
- **Decimals in the browser**: JavaScript has no exact 0.1, so I ran the workspace's zod step check on every allowed value
  (20–400 by 0.01, 10–250 by 0.1): none is refused, and no value with one more decimal gets through.
