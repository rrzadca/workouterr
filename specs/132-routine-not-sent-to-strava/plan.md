---
spec: spec.md
status: done
---

# Plan: 132. "Send to Strava" on a routine

## Approach

- One new column on the routine, `send_to_strava`, true by default, and one optional field, `sendToStrava`, in the routine's request and answer. In the
  request, missing or null means "keep what is stored", as `ExerciseRequest.ShowInProgress` does.
- The setting is checked in `StravaUploadOutbox.AddAsync`, where the upload is queued, in the same query as the auto-upload switch. So nothing changes in the
  worker, the uploader or the card, and an upload already queued never reads it.
- The Routines page reads the Strava connection and hands the editor whether there is one. The editor shows the switch, and sends the field, only then.

Alternatives not taken: checking it in the worker (an upload already waiting would stop), copying it onto the session at its start (rejected in the spec, Q1),
and a separate endpoint for the switch (it wouldn't be saved or cancelled with the rest of the editor).

## Changes

- **Database**: `Routine.SendToStrava`, a `bool` that starts as `true`, mapped with `HasDefaultValue(true).HasSentinel(true)`, like `User.RestTimerSound`. The
  sentinel is the value EF Core takes as "not set": were it `false`, a new routine with the switch off would be stored as on. (Found in the build: EF Core
  already picks `true` for a `bool` with that default, so the line only says it openly.) Migration
  `AddRoutineSendToStrava`: the routines there are get `true` from the column's default.
- **API, routines** (`RoutineContracts.cs`, `RoutineEndpoints.cs`): `bool? SendToStrava = null`, last in `RoutineRequest` and in `RoutineResponse`, so it is
  optional in both. `ValidateAndApplyAsync` sets `request.SendToStrava ?? routine.SendToStrava`, which also gives a new routine its `true`.
- **API, upload** (`StravaUploadOutbox.cs`, `SessionEndpoints.cs`): `AddAsync` also takes the session's `RoutineId`, and queues only when the user's connection
  has auto-upload on and that routine has the setting on. An archived routine counts like any other.
- **API, no change needed**: the export lists `RoutineResponse`, so it gets the field, and its format version stays 1, as the change is backward compatible. The
  demo's routines are made with the default.
- **Contract**: regenerate `contracts/openapi/workouterr.json` and `web/projects/api-client`; the diff must only add.
- **Web, `StravaConnectionService`**: a computed `connected`: the status has loaded and holds a connection, whatever its auto-upload or `needsReconnect`. A
  missing, failed or unconfigured one is `false`.
- **Web, `Routines`**: injects the service and passes `connected` to the editor as a signal, in `RoutineEditorDialogData`.
- **Web, `RoutineEditorDialog`**: `sendToStrava` in the form's draft (`routine?.sendToStrava ?? true`), and a `rad-form-input-switch` (`size="lg"`) under the name
  and the description, above the history note, while `connected` is true. Two things are kept apart:
  - what is compared for unsaved changes always holds the switch's value, so a status that arrives late is no change;
  - what is sent holds the field only while the switch is shown.
- **Web, finish dialog**: no code change; a test fixes that `routineWithSaved` leaves the field out.
- **Texts** (`en.json`, `pl.json`): `routines.sendToStrava` ("Send to Strava", "Wysyłaj do Stravy"), and the new `settings.strava.autoUploadDescription` from Q4.
- **End-to-end**: nothing new. Its server has Strava configured, but no account there is connected, so the switch isn't there. The existing tests must pass as
  they are.
- **Docs**: the spec's scope changes in `project-scope.md`; Routines in `api/CLAUDE.md`; `Features/Strava/CLAUDE.md` (the outbox's condition);
  `features/routines/CLAUDE.md` (the switch, compared and sent apart) and `features/settings/CLAUDE.md` (`connected`, and who reads it).

**Found while planning**: the spec says the connection is loaded once after login. In fact the service is created, and asks, when something first uses it, which
today is Settings. That is why the Routines page injects it, not the editor: the request goes out with the page, so the switch is normally there when the editor
opens. The behaviour in the spec doesn't change. The Routines page makes one more request, once per visit to the app.

## Tests

Each is written first and seen failing, except those marked "guard": they fix behaviour that already holds.

| Criterion | Test | Where |
| --------- | ---- | ----- |
| AC-1 | `RoutineNotSentToStrava_QueuesNothing_AndTheSessionIsFinished` (in progress, then finished) | `StravaUploadTests` |
| AC-2 | the existing upload tests, unchanged (guard) | `StravaUploadTests` |
| AC-3 | `SessionSavedFinished_OfARoutineNotSentToStrava_QueuesNothing` | `StravaUploadTests` |
| AC-4 | `RoutineSwitchedDuringTheSession_CountsAsItIsAtTheFinish` (theory: off, on) | `StravaUploadTests` |
| AC-5 | `RoutineSwitchedOnAfterTheFinish_DoesNotSendThePastSession` | `StravaUploadTests` |
| AC-6 | `RoutineSwitchedOffAfterTheFinish_StillSendsTheUploadWaiting` (guard) | `StravaUploadTests` |
| AC-7 | `RoutineNotSentToStrava_ArchivedDuringTheSession_QueuesNothing` | `StravaUploadTests` |
| AC-8 | `LastUpload_StaysTheLastOneSent_AfterASessionKeptOffStrava` | `StravaUploadTests` |
| AC-9 | `SendToStrava_IsOnByDefault_AndAnsweredByEveryEndpoint` | `RoutineEndpointTests` |
| AC-9 | `SendToStrava_IsStoredOnAndOff` (the sentinel) | `RoutineStorageTests` |
| AC-10 | `Update_WithoutSendToStrava_KeepsWhatIsStored` (off and on) | `RoutineEndpointTests` |
| AC-11 | `ExportData_CarriesSendToStrava_OfEachRoutine` | `ExportEndpointTests` |
| AC-12 | manual: the migration's SQL is read, then applied to the dev database with routines in it | |
| AC-13 | the contract's diff only adds | `check-openapi.sh`, `check-api-client.sh` |
| AC-14 | a new routine: the switch is on; switched off, saved, and off when opened again | `routines.spec.ts` |
| AC-15 | a routine with it off: switched on and saved | `routines.spec.ts` |
| AC-16 | no switch and no field in the save: not connected, not configured, failed to load | `routines.spec.ts` |
| AC-17 | the switch is there with auto-upload off, and with `needsReconnect` | `routines.spec.ts` |
| AC-18 | Cancel asks after a switch; closes at once when the status arrived after opening | `routines.spec.ts` |
| AC-19 | `routineWithSaved` of a routine with it off has no `sendToStrava` (guard) | `save-to-routine.spec.ts` |
| AC-20 | the text under the switch, in English and Polish | `strava-card.spec.ts` |
| AC-21 | manual, by the owner after the deploy | |

The Routines tests that log in ("starting a routine") also answer the new Strava request; what they check stays the same.

## Order of work (every step ends green)

1. The column: entity, mapping, migration and the storage test. Then AC-12, on the dev database.
2. The field in the request and the answer, with AC-9 to AC-11, then the contract and the client (AC-13).
3. The outbox's condition, with AC-1 to AC-8.
4. The service's `connected`, the page and the editor's switch, with AC-14 to AC-19.
5. The card's text, with AC-20.
6. The scope and the notes, then every check: `dotnet build`, `dotnet test`, `dotnet format --verify-no-changes`; web lint, `format:check`, build, unit
   tests and `npm run e2e`. The editor is also looked at in both themes and both languages, with a connection faked in the browser.

## Deploy and risks

- **Migration**: one column with a constant default. PostgreSQL stores such a default without rewriting the table, so it is instant. Nothing else to prepare on the
  server.
- **Between the migration and the new API**, the old one keeps working: it doesn't know the column, and its new routines get `true` from the database.
- **Rollback** to the old API: the column stays and does no harm, but routines with the switch off are uploaded again while it runs.
- **Open tabs** leave the field out when they save, which keeps what is stored.
- **After the deploy**: AC-21, by the owner. The session screen doesn't change, so no `/ipad-check` is due.

## Open questions

None.
