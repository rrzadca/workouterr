import { TrackedMetrics, tracksReps, tracksWeight } from '../exercises/tracked-metrics';
import { required } from '../metric-values';
import { Target } from '../progression/target';
import { SessionSet } from './session-set';

/**
 * The base of a routine entry's exercise in a session (`project-scope.md`, Routines → Progression rules), as
 * `BaseRules.Find` in the API: what was aimed at, judged by the logged sets among the first `routineSetCount`. The
 * first of them when they all have one weight that isn't the target's; the lowest reps or time when every set was
 * logged and beat the target's at its weight (or without a weight); else the target, so one odd set doesn't change the
 * plan. A failed first set (0 reps or 0 s) leaves the target too.
 */
export function findBase(
  metrics: TrackedMetrics,
  target: Target,
  routineSetCount: number,
  sets: readonly SessionSet[],
): Target {
  const loggedSets = sets.slice(0, routineSetCount).filter((set) => set.logged);
  if (loggedSets.length === 0) {
    return target;
  }

  // The reps or the time, whichever the metrics track.
  const amountField = tracksReps(metrics) ? 'reps' : 'timeSeconds';
  const amounts = loggedSets.map((set) => required(set[amountField]));
  // Weights are compared, never computed, so plain numbers stay exact (see `preSelectMark`).
  if (tracksWeight(metrics)) {
    const weight = required(loggedSets[0].weight);
    if (loggedSets.some((set) => required(set.weight) !== weight)) {
      return target;
    }
    if (weight !== required(target.weight)) {
      return amounts[0] > 0 ? { ...target, weight, [amountField]: amounts[0] } : target;
    }
  }

  const lowest = Math.min(...amounts);
  return loggedSets.length === routineSetCount && lowest > required(target[amountField])
    ? { ...target, [amountField]: lowest }
    : target;
}
