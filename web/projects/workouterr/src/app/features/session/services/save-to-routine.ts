import {
  routineEntryRequestSetsMax,
  type RoutineEntryRequest,
  type RoutineRequest,
  type RoutineResponse,
  type SessionExerciseResponse,
} from '@workouterr/api-client';
import { type Ladder, ladderFields, storedLadder } from '../../routines/ladder';
import { hasLoggedSet, loggedSetCount } from './session-changes';

// What finishing a session can save into its routine (project scope, Session tracking → finishing): a swapped or extra
// exercise that was done, with the sets, rest time and progression the user set for it.
export interface ExerciseToSave {
  exercise: SessionExerciseResponse;
  sets: number;
  restSeconds: number;
  // The rep ladder of a WEIGHT + REPS exercise or the time ladder of a WEIGHT + TIME one; null for the others (± one
  // step).
  ladder: Ladder | null;
}

// A routine entry's own exercise whose number of sets the user changed during the session (task 114).
export interface SetChange {
  exercise: SessionExerciseResponse;
  // The routine's number of sets, and the one to save instead.
  routineSets: number;
  sets: number;
}

// The number of sets the finish dialog offers to save for a routine entry's exercise that was done; null when there is
// nothing to offer. An added set counts once it is logged; a set removed counts whatever is logged, so a set only left
// unlogged never makes the routine shorter. `routineSets` is undefined when the entry is gone from the routine.
export function setChangeOf(exercise: SessionExerciseResponse, routineSets: number | undefined): SetChange | null {
  if (exercise.kind !== 'ROUTINE' || routineSets === undefined || !hasLoggedSet(exercise)) {
    return null;
  }
  const sets =
    exercise.sets.length < routineSets
      ? exercise.sets.length
      : Math.min(routineEntryRequestSetsMax, Math.max(routineSets, loggedSetCount([exercise])));
  return sets === routineSets ? null : { exercise, routineSets, sets };
}

// Whether the finish dialog offers to save the exercise as a new entry: a swapped or extra one with a logged set.
export function isNewToRoutine(exercise: SessionExerciseResponse) {
  return exercise.kind !== 'ROUTINE' && hasLoggedSet(exercise);
}

// The routine's update: every entry kept as it is (with its ID, so its history stays), a swap in place of the entry it
// replaced (that entry removed: the routine now does the new exercise there), extras added at the end. A swap whose
// entry is gone from the routine since is added at the end too. A set change gives its entry only a new number of sets,
// and is left out when the entry is gone.
export function routineWithSaved(
  routine: RoutineResponse,
  saves: readonly ExerciseToSave[],
  setChanges: readonly SetChange[],
): RoutineRequest {
  const newEntry = (save: ExerciseToSave): RoutineEntryRequest => ({
    exerciseId: save.exercise.exerciseId,
    sets: save.sets,
    restSeconds: save.restSeconds,
    ...ladderFields(save.ladder),
  });
  const swaps = new Map(
    saves
      .filter((save) => save.exercise.kind === 'SWAPPED' && save.exercise.routineEntryId)
      .map((save) => [save.exercise.routineEntryId, save]),
  );
  const changedSets = new Map(setChanges.map((change) => [change.exercise.routineEntryId, change.sets]));
  const entries = routine.entries.map((entry): RoutineEntryRequest => {
    const swap = swaps.get(entry.id);
    return swap
      ? newEntry(swap)
      : {
          id: entry.id,
          exerciseId: entry.exerciseId,
          sets: changedSets.get(entry.id) ?? entry.sets,
          restSeconds: entry.restSeconds,
          ...ladderFields(storedLadder(entry)),
        };
  });
  const replaced = new Set(routine.entries.map((entry) => entry.id));
  const added = saves.filter(
    (save) => save.exercise.kind === 'EXTRA' || !replaced.has(save.exercise.routineEntryId ?? ''),
  );
  return {
    name: routine.name,
    description: routine.description,
    entries: [...entries, ...added.map(newEntry)],
  };
}
