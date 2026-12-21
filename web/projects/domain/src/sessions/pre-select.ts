import { TrackedMetrics } from '../exercises/tracked-metrics';
import { required } from '../metric-values';
import { ProgressionMark } from '../progression/progression-mark';
import { Target } from '../progression/target';
import { SessionSet } from './session-set';

/**
 * The mark the app pre-selects for a routine entry's exercise in a session (`project-scope.md`, Session tracking →
 * Per exercise in a session), as `PreSelectRules.Mark` in the API: increase when each of the routine's sets was
 * logged and met or beat the target on every tracked metric, else keep; decrease is never pre-selected. The routine's
 * sets are the first `routineSetCount` sets: sets added after them are ignored, and with sets removed in the
 * session, not all of them were logged. Swapped and extra exercises have no mark, so this isn't asked for them.
 */
export function preSelectMark(
  metrics: TrackedMetrics,
  target: Target,
  routineSetCount: number,
  sets: readonly SessionSet[],
): ProgressionMark {
  const routineSetsMetTarget =
    sets.length >= routineSetCount &&
    sets.slice(0, routineSetCount).every((set) => set.logged && meetsTarget(set, target, metrics));
  return routineSetsMetTarget ? 'INCREASE' : 'KEEP';
}

// Weights are compared, never computed, so plain numbers stay exact here: two decimals parsed to their nearest
// doubles keep their order (41.24 < 41.25) and equal decimals parse to the same double.
function meetsTarget(set: SessionSet, target: Target, metrics: TrackedMetrics) {
  switch (metrics) {
    case 'WEIGHT_REPS':
      return required(set.weight) >= required(target.weight) && required(set.reps) >= required(target.reps);
    case 'REPS':
      return required(set.reps) >= required(target.reps);
    case 'TIME':
      return required(set.timeSeconds) >= required(target.timeSeconds);
    case 'WEIGHT_TIME':
      return (
        required(set.weight) >= required(target.weight) && required(set.timeSeconds) >= required(target.timeSeconds)
      );
  }
}
