---
spec: spec.md
status: done
---

# Plan: 128. View on Strava

## Approach

- `GetActivity` already loads the whole row, so the API only turns `source_id` into a number: no new query, column or migration.
- The rule is a private method beside `SportName` in `ActivityEndpoints`: the archive's `source_id` read with the same `long.TryParse` as the import
  (digits only), else null. `demo-1` fails it, so there is no mention of demos. Rejected: a property on `Activity`, as only this answer needs it.
- The web app gets one small component, `StravaActivityLink`, which takes the ID and holds the address, the new tab, its announcement and the height.
  The details and the Strava card both use it. Each decides itself whether there is an ID to show.
- The announcement is hidden text inside the link ("(opens in a new tab)"), not an `aria-label`: a label would replace the visible text, and the two
  could drift apart.

## Changes

- **API** (through `api-change`):
  - `ActivityDetailsResponse` gets `long? StravaActivityId = null`, last. The default makes it optional in the document; it is still always sent, as
    a number or null.
  - `ActivityEndpoints`: the private method, and the field in the answer.
  - The OpenAPI document and the generated client: `stravaActivityId`, `int64` or null, not in `required`, so `zod.int().nullish()` in the browser.
- **Web**:
  - `features/activities/strava-activity-link/` (new): `StravaActivityLink`, with a required `activityId` input. The link has the card's present look, is at
    least `min-h-control-sm` (44 px) high, and is `relative`: the hidden text is positioned absolutely, and would otherwise escape the dialog's
    scrolling part.
  - `activity-details`: the source and the link share a `flex-wrap` row, so the link goes under the source when both don't fit. Without an ID the row holds
    only the source, as today.
  - `strava-card.html`: its `<a>` becomes the component. The condition stays.
  - Texts, English and Polish: `settings.strava.viewOnStrava` moves to `activities.viewOnStrava`, as both places use it; new `activities.opensInNewTab`
    ("(opens in a new tab)", "(otwiera się w nowej karcie)").
- **End-to-end**: `e2e/history.spec.ts`, the imported activity's test, also measures the link, on the iPad and resized to a phone.
- **Docs**: the spec's scope change in `project-scope.md`; the field in `api/…/Features/Activities/CLAUDE.md`; the component in `web/CLAUDE.md`
  (`features/activities/`) and a pointer to it in the notes of History and Settings.

## Tests

Each is written first and seen failing, unless the row says otherwise.

| Criterion | Test | Where |
| --------- | ---- | ----- |
| AC-1 | The archive activity's test gets the ID 16012345678 and expects that number | `ActivityEndpointTests.cs` |
| AC-2 | The Garmin activity's test gets a numeric ID, and expects the field present and null | `ActivityEndpointTests.cs` |
| AC-3 | `ADemosActivity_HasEveryDetail_ForThatDemoOnly` already compares whole answers, so it expects null by itself. It can't fail first; I check it by breaking the rule for a moment | `DemoAccountTests.cs` |
| AC-4 | The field is in the schema and not in `required`; then the document's diff and `check-openapi.sh` | `OpenApiDocumentTests.cs`, by script |
| AC-5 | The link's address, `target`, `rel` and full name, in both languages; the details show it beside the source | `strava-activity-link.spec.ts` (new), `activity-details.spec.ts` |
| AC-6 | No link for null and for a missing field; the source stays. Passes from the start, so it is checked by removing the condition for a moment | `activity-details.spec.ts` |
| AC-7 | Found by its role and full name; 44 px high; the details and the page hide no width; iPad both ways and a 375 px phone | `e2e/history.spec.ts` |
| AC-8 | The uploaded session's link has the same address, and now the name, `target` and `rel` | `strava-card.spec.ts` |
| AC-9 | The owner opens an activity from before Garmin on the iPad | by hand, after the deploy |

Two details of the tests:

- `hiddenWidth` (`e2e/frame.ts`) looks only inside `main`, and a dialog is outside it. AC-7 therefore also measures the dialog's `[data-part="details"]`.
- `NewActivity` gives rows a random hexadecimal ID, which is all digits about once in 1,800 runs. The tests that compare whole answers therefore set
  the ID themselves, or they would fail now and then.

## Order of work

Every step ends with every check passing.

1. The API field with its tests, then the document and the client (AC-1 to AC-4).
2. `StravaActivityLink` with its texts, used in the Strava card in the same step, so the old text's key has no gap (AC-5's link, AC-8).
3. The link in the details (AC-5, AC-6), then the end-to-end check (AC-7).
4. The docs, then every check on both sides, `npm run e2e` included.

## Deploy and risks

- Nothing to migrate or configure, and a rollback needs nothing. An open tab from before the deploy ignores the new field; the new app without the field
  shows no link.
- **An ID JavaScript can't hold**: the import accepts any 64-bit number, but the browser's schema refuses one above 2^53, and the whole details would then
  fail to load. Strava's IDs are about 500,000 times smaller, so only a file altered by hand could do it. Accepted, without extra code.
- **The Strava app**: if it is installed on the iPad, iPadOS may open the link there instead of in a tab. Workouterr stays open either way; AC-9 shows which
  happens.
- The card's "last upload" line becomes higher, as its link grows to 44 px. The spec asks for that.
- The live session screen isn't touched, so no `/ipad-check` run is due.
