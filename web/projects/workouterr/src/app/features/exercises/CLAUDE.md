# Exercises

Loaded when you work on this folder. The conventions the whole app shares are in `web/CLAUDE.md`.

- Exercises (`src/app/features/exercises/`): the page loads every exercise of the view (active or archived) once and
  filters by name and muscle group in the browser; `ExerciseEditorDialog` is the form, opened from a row or "New
  exercise", and `ExerciseApi` the calls that change something. A form field typed as text but sent as a number (a
  step) is checked with the request field's zod schema through a string schema (`sentAs` in
  `core/utils/sent-as.ts`), because Signal Forms needs a schema of the field's own type.
  `core/utils/format.ts` writes and reads decimals and durations (written in the language's format without a
  thousands separator, read with a point or a comma); `core/api/request-error.ts` turns a failed
  request into the `unreachable` / `serverError` message every page shows. The editor disables the tracked metrics
  of an exercise the API marks `isUsed`, with a hint saying why. Its Strava exercise field opens
  `StravaExercisePickerDialog` (search over the labels and family names, grouped by family); the list comes from
  `StravaExerciseTypes` (root service, `/api/strava/exercise-types` once per page load). On a new exercise, a pick
  fills the name, metrics and muscle groups the user hasn't changed (Signal Forms' `dirty()`) or left empty.
  Every search (the library, both pickers) ignores case and accents (`matchesSearch` in `core/utils/search.ts`).
  Both pickers (`ExercisePickerDialog`, `StravaExercisePickerDialog`) are framed by `PickerDialogLayout` (title,
  search, a `[pickerFilters]` slot, the scrolling list, no-matches text, Cancel), with `button[appPickerRow]` rows.
- "Show in progress" (task 74) is in the editor only for WEIGHT_REPS; for the other metrics the request sends it off. The
  API's refusal of one more than the limit carries the limit (`maxShownInProgress`), which the message shows, so the
  number lives once, in the API.
