import { ProgressionMark } from '../progression/progression-mark';
import { ProgressionStrategy } from '../progression/progression-strategy';
import { Target } from '../progression/target';
import { SessionExerciseKind } from './session-exercise-kind';

/** A finished session, as much of it as prefill needs: when it started and its exercises in order. */
export interface PastSession {
  /** An ISO 8601 instant. */
  startedAt: string;
  exercises: readonly PastSessionExercise[];
}

/**
 * An exercise of a `PastSession`. A routine entry's exercise (`ROUTINE`) has the entry's progression strategy (as the
 * routine holds it now) and the mark set in that session; a swapped or extra one has neither. A swapped exercise keeps
 * the routine entry it replaced.
 */
export interface PastSessionExercise {
  id: string;
  exerciseId: string;
  kind: SessionExerciseKind;
  target?: Target;
  /** How many of its sets were logged; 0 means skipped. */
  loggedSets: number;
  routineEntryId?: string;
  strategy?: ProgressionStrategy;
  mark?: ProgressionMark;
}
