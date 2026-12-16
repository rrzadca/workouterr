import { TrackedMetrics } from '../exercises/tracked-metrics';

/**
 * How a routine entry's target moves between sessions: the exercise's tracked metrics and steps, and the entry's rep
 * ladder. WEIGHT_REPS has a rep ladder (strictly ascending rungs) and a weight step; REPS has neither (the step is
 * always 1 rep); TIME has a time step.
 */
export interface ProgressionStrategy {
  metrics: TrackedMetrics;
  repLadder?: readonly number[];
  /** In kg, at most 2 decimal places. */
  weightStep?: number;
  /** In whole seconds. */
  timeStepSeconds?: number;
}
