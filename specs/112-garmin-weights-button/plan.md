---
spec: spec.md
status: done
---

# Plan: 112. Import the weights with a button

**Approach.** Keep task 111's reading and rounding, keep its rule for the dates (Garmin's weight replaces the app's, other dates stay), and call it from a new endpoint instead of the command. No migration and no new domain rule.

## API (`api-change` skill)
- `POST /api/garmin/weights/import`, no body, for the logged-in user. 200 answers `imported` and `leftOut` (counts only); 404 without a connection.
- Any other failure is a 409 problem with a `reason`: `KEY_REFUSED`, `PAUSED`, `GARMIN_UNREACHABLE`, `UNREADABLE` or `NO_WEIGHTS`. Same pattern as the Strava archive's import problem.
- `GarminWeightImport` takes the user's ID, not an email, and loses `--apply`. In one transaction, under the user's lock, it deletes the app's weights on Garmin's dates, except those already the same, and adds the missing ones.
- No usable weight from Garmin: it stops with `NO_WEIGHTS` before anything is deleted.
- `garmin import-weights` is removed; `garmin connect` and `disconnect` stay.

## Web
- `GarminService.importWeights()` posts and parses the answer; a helper turns the 409 into its reason.
- `GarminCard` gets the "Weights" part: help text, button, busy state, then a toast with the result, or the failure on the card. The button is hidden when the key must be replaced.
- New `ImportWeightsDialog`, modelled on `DeleteStravaArchiveDialog`: the fixed warning, the advice to download the export first, Cancel and a red "Import".
- English and Polish texts, with plural forms for the counts.

## Order of work
1. Set the spec to `approved` with your four answers, save this plan as `specs/112-garmin-weights-button/plan.md`, and tick task 111 with its spec `done`.
2. API tests first, seen failing: move task 111's cases from the command to the endpoint, then add dates only the app has, no weights, every failure, 401 and 404 (AC-1 to AC-9). Then the code.
3. Regenerate the OpenAPI document and the client; check that the diff only adds (AC-13).
4. Component tests first, then the card and the dialog (AC-10 to AC-12).
5. Docs: `project-scope.md`, the API, Garmin and Settings notes, and `docs/server-setup.md` without "Import the weights, once".
6. All checks: API build, tests and format; web lint, build and tests; both contract scripts. The existing end-to-end tests run in CI; no new one, as that stack has no Garmin.

## Deploy and risks
- Merging deploys the button and imports nothing. Then you download the export, tap the button and check the Measures page (AC-14).
- Replaced weights can't be brought back in the app: the export is only a copy to read or retype from.
- The import has never stored your real data. An unexpected answer stops it with nothing changed.
- If the connection drops while it runs, the card can show a failure although the import finished. Running it again is safe.
