/**
 * The values every set of an exercise in a session starts from, e.g. 10 reps @ 40 kg. Only the exercise's tracked
 * metrics are set: weight and reps for WEIGHT_REPS, reps for REPS, time for TIME, weight and time for WEIGHT_TIME.
 */
export interface Target {
  /** In kg. */
  weight?: number;
  reps?: number;
  /** In whole seconds. */
  timeSeconds?: number;
}
