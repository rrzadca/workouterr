# Routines

Loaded when you work on this folder. The conventions the whole app shares are in `web/CLAUDE.md`.

- Routines (`src/app/features/routines/`): the page loads the routines of the view and every exercise (active and
  archived, so an entry's exercise always has a name), and opens `RoutineEditorDialog` from a row or "New routine".
  The editor holds the entries in a signal, each with its stored ID (null for a new one), and a save PUTs the whole
  routine in its order: that is how reordering keeps an entry's history. Exercises come from `ExercisePickerDialog`
  (`features/exercises/`, active exercises only, reused for swaps later). `Stepper` (sets, rest: typed values are read
  on blur or Enter and kept within the limits) and `LadderEditor` (sorted rungs, checked with the request's ladder
  schema; its `unit` is `reps` for a rep ladder or `seconds` for a time ladder, typed as `45` or `1:30` and shown as
  `45 s` or `1:30`) are app components. `ladder.ts` holds everything that differs between the two ladders in one
  table (`ladderUnits`: the request field, a new entry's rungs, the empty-ladder message, the editor's parse, format,
  texts and limits) and says which ladder an exercise's metrics need (`ladderUnitOf`: WEIGHT + REPS reps, WEIGHT +
  TIME seconds), a new entry's (`newLadderFor`), a stored entry's (`storedLadder`) and the request's `repLadder` /
  `timeLadder` pair (`ladderFields`); the routine editor and the finish dialog's save into the routine both use it. A
  stored entry whose exercise now needs the other ladder opens with an empty one (`isEmptyLadder`), which Save asks
  to fill. `core/utils/plural.ts` picks a count's translation key (`.one`, `.few`, …) by `Intl.PluralRules`, since
  Transloco has no plural syntax. Each active routine's row has a Start button: any routine
  starts here, the start page offering only the plan's suggestion. Both pages start through `SessionStarter`
  (`features/session/services/`, provided by each page), which asks for the session in progress and the active plan
  (`ActivePlanService.fetch()`: the rotation as it is now, whichever device moved it) and then `LiveSession.begin`,
  which asks for the routine's start data (`GET /api/sessions/start/{routineId}`); any failure shows under the page's
  title and starts nothing.
- "Send to Strava" (task 132): the editor shows the switch, and sends the field, only while `stravaConnected` (a signal
  in the dialog's data) is true; left out, the API keeps what is stored. What is compared for unsaved changes
  (`edited()`) always holds it, so a connection that arrives with the editor open is no change. The page injects
  `StravaConnectionService`, not the editor: the service asks when it is first used, and the answer should be there
  before the editor opens.
