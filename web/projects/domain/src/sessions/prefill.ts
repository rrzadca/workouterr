import { applyProgression } from '../progression/progression';
import { Target } from '../progression/target';
import { PastSession, PastSessionExercise } from './past-session';

/**
 * The target an exercise starts from in a new session, and the past session exercise it was worked out from: the
 * session whose numbers the app shows as the previous ones.
 */
export interface Prefill {
  target: Target;
  sessionExerciseId: string;
}

/**
 * The target for an exercise in a new session (`project-scope.md`, Session tracking → Prefill; Swapped and extra
 * exercises), as `PrefillRules.Find` in the API: a routine entry's (`routineEntryId` given) comes from the last
 * session where that entry was done, else, like a swapped or extra exercise's, from the last session where the
 * exercise was done in any way. Done means at least one logged set, so a skipped exercise or an entry swapped out
 * doesn't count. The target found is adjusted by the mark set on it, using its entry's strategy. Null when there's no
 * such session: the user enters the target. `history` is the user's finished sessions, in any order. Throws when an
 * exercise that was done has no target, or has a mark without a strategy.
 */
export function findPrefill(
  exerciseId: string,
  routineEntryId: string | undefined,
  history: readonly PastSession[],
): Prefill | null {
  // Most recent session first (a stable sort, as the API's); within a session, the exercises in their order.
  const doneExercises = [...history]
    .sort((first, second) => Date.parse(second.startedAt) - Date.parse(first.startedAt))
    .flatMap((session) => session.exercises)
    .filter((exercise) => exercise.loggedSets > 0);

  const source =
    (routineEntryId === undefined
      ? undefined
      : doneExercises.find((exercise) => exercise.kind === 'ROUTINE' && exercise.routineEntryId === routineEntryId)) ??
    doneExercises.find((exercise) => exercise.exerciseId === exerciseId);

  return source === undefined ? null : { target: nextTarget(source), sessionExerciseId: source.id };
}

function nextTarget(source: PastSessionExercise) {
  if (source.target === undefined) {
    throw new Error(`Session exercise ${source.id} has logged sets but no target.`);
  }
  if (source.mark === undefined) {
    return source.target;
  }
  if (source.strategy === undefined) {
    throw new Error(`Session exercise ${source.id} has a mark but no progression strategy.`);
  }
  return applyProgression(source.target, source.mark, source.strategy);
}
