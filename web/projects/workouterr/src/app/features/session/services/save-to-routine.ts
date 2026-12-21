import type {
  RoutineEntryRequest,
  RoutineRequest,
  RoutineResponse,
  SessionExerciseResponse,
} from '@workouterr/api-client';
import { type Ladder, ladderFields } from '../../routines/ladder';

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

// The swapped and extra exercises the finish dialog offers to save: those with a logged set, in the session's order.
export function exercisesToOffer(exercises: readonly SessionExerciseResponse[]) {
  return exercises.filter(
    (exercise) => exercise.kind !== 'ROUTINE' && exercise.sets.some((set) => set.loggedAt !== null),
  );
}

// The routine's update: every entry kept as it is (with its ID, so its history stays), a swap in place of the entry it
// replaced (that entry removed: the routine now does the new exercise there), extras added at the end. A swap whose
// entry is gone from the routine since is added at the end too.
export function routineWithSaved(routine: RoutineResponse, saves: readonly ExerciseToSave[]): RoutineRequest {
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
  const entries = routine.entries.map((entry): RoutineEntryRequest => {
    const swap = swaps.get(entry.id);
    return swap
      ? newEntry(swap)
      : {
          id: entry.id,
          exerciseId: entry.exerciseId,
          sets: entry.sets,
          restSeconds: entry.restSeconds,
          repLadder: entry.repLadder,
          timeLadder: entry.timeLadder ?? null,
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
