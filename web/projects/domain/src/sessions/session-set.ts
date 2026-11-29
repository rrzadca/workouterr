/**
 * One set of an exercise in a session. It starts from the target and holds the actual values once logged; the
 * values of a set not logged are ignored. Logged sets may be 0 reps or 0 s (a failed attempt).
 */
export interface SessionSet {
  logged: boolean;
  /** In kg. */
  weight?: number;
  reps?: number;
  /** In whole seconds. */
  timeSeconds?: number;
}
