---
spec: spec.md
status: done
---

# Plan: 131. Delete an activity

## Approach

- One new endpoint that deletes the row, and a button with a confirmation built like a session's. The database already deletes the recording with the activity.
- No migration, and no change to the Garmin sync, the archive import, the privacy policy or the export.
- A separate small dialog, not the session's: that one sends a version and handles a conflict, which activities don't have.

## Changes

- **API** (`ActivityEndpoints.cs`): `DELETE /api/activities/{id:guid}`, named `DeleteActivity`, beside the reads, so a demo can use it. In one transaction it takes the user's lock (`ActivityWrites.LockAsync`), deletes by ID and user, and always answers 204.
- **Contract**: regenerate `contracts/openapi/workouterr.json` and `web/projects/api-client`; the diff must only add.
- **Web, new**: `ActivityApi.delete` (`features/activities/`) and `DeleteActivityDialog` (`features/history/delete-activity-dialog/`), with the name, date, text, errors and retry.
- **Web, `SessionChangesDialogs`**: gets `deleteActivity`, which opens the dialog and shows "Activity deleted.". Renamed `EntryChangesDialogs`, as it is no longer only about sessions.
- **Web, `EntryDetailsDialog`**: Delete beside Close once an activity has loaded; afterwards it reports `deleted` and closes, as for a session.
- **Web, `History`**: after a deleted activity, take it out of the activities and ask for them again; today only the sessions follow. The start page needs no change: it already reloads the week and the year card.
- **Texts**: `activities.deleteDialog.*` in `en.json` and `pl.json`.
- **Docs**: the spec's scope changes, `docs/design/README.md`, and the notes of Activities (API) and History (web).

## Tests

Each is written first and seen failing. Existing checks that an activity has only Close change to Delete and Close.

| Criterion | Test | Where |
| --------- | ---- | ----- |
| AC-1 | `Delete_RemovesTheActivityWithItsRecording_AndNothingElse` | `ActivityEndpointTests` |
| AC-2 | `Delete_OfAnUnknownOrAnotherUsersActivity_Answers204_AndDeletesNothing` | `ActivityEndpointTests` |
| AC-3 | `Delete_NeedsALogin` | `ActivityEndpointTests` |
| AC-4 | `Delete_ForADemoUser_RemovesAnActivityOfItsTemplate` | `ActivityEndpointTests`, beside the other demo test |
| AC-5 | the contract's diff only adds | `check-openapi.sh`, `check-api-client.sh` |
| AC-6 to AC-10 | the button in each state, the text in both languages, cancel, success, failure then retry | `entry-details-dialog.spec.ts` |
| AC-11 | a deleted activity leaves the week and the year, on those shown | `home.spec.ts` |
| AC-12 | a deleted activity leaves its week; the last one under the filter | `history.spec.ts` |
| AC-13 | an imported activity is deleted, and still gone after a reload | `e2e/history.spec.ts` |
| AC-14 | the details and the confirmation of an activity | `e2e/control-sizes.spec.ts` |

## Order of work (every step ends green)

1. Mark the spec approved and save this plan as `specs/131-delete-activity/plan.md`, with the tests as the template's table.
2. The endpoint with its API tests, then the contract and the client.
3. The dialog, its texts and the button, with their unit tests.
4. History following the delete, and the start page's test.
5. End-to-end tests, then the docs, then every check: `dotnet build` and `dotnet test`; web lint, build, unit tests and `npm run e2e`.

## Deploy and risks

- Nothing to prepare on the server. The endpoint is an addition, so open tabs keep working, and a rollback only removes the button.
- A Garmin activity from the last 14 days comes back within about 10 minutes unless it is deleted in Garmin Connect too. This is accepted in the spec.
- The live session screen doesn't change, so no `/ipad-check` is due.
