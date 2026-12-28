import { TrackedMetrics, tracksReps, tracksTime, tracksWeight } from '../exercises/tracked-metrics';
import { required } from '../metric-values';
import { ProgressionMark } from '../progression/progression-mark';
import { Target } from '../progression/target';
import { findBase } from './base';
import { SessionSet } from './session-set';

/**
 * The mark the app pre-selects for a routine entry's exercise in a session (`project-scope.md`, Session tracking →
 * Per exercise in a session), as `PreSelectRules.Mark` in the API: increase when each of the routine's sets was
 * logged and met or beat the base (`findBase`: the target, unless the sets were done at another weight or beat it) on
 * every tracked metric, else keep; decrease is never pre-selected. The routine's
 * sets are the first `routineSetCount` sets: sets added after them are ignored, and with sets removed in the
 * session, not all of them were logged. Swapped and extra exercises have no mark, so this isn't asked for them.
 */
export function preSelectMark(
  metrics: TrackedMetrics,
  target: Target,
  routineSetCount: number,
  sets: readonly SessionSet[],
): ProgressionMark {
  const sessionBase = findBase(metrics, target, routineSetCount, sets);
  const routineSetsMetBase =
    sets.length >= routineSetCount &&
    sets.slice(0, routineSetCount).every((set) => set.logged && meets(set, sessionBase, metrics));
  return routineSetsMetBase ? 'INCREASE' : 'KEEP';
}

// Weights are compared, never computed, so plain numbers stay exact here: two decimals parsed to their nearest
// doubles keep their order (41.24 < 41.25) and equal decimals parse to the same double.
// Every value the metrics track met or beat the base's.
function meets(set: SessionSet, sessionBase: Target, metrics: TrackedMetrics) {
  return (
    (!tracksWeight(metrics) || required(set.weight) >= required(sessionBase.weight)) &&
    (!tracksReps(metrics) || required(set.reps) >= required(sessionBase.reps)) &&
    (!tracksTime(metrics) || required(set.timeSeconds) >= required(sessionBase.timeSeconds))
  );
}
