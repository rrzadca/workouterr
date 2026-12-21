import type { RoutineEntryRequest, TrackedMetrics } from '@workouterr/api-client';

// What a ladder's rungs count: reps (WEIGHT + REPS) or seconds (WEIGHT + TIME).
export type LadderUnit = 'reps' | 'seconds';

// A routine entry's ladder as the editors hold it: its unit is known even while it has no rung yet.
export interface Ladder {
  readonly unit: LadderUnit;
  readonly rungs: readonly number[];
}

// The ladder a routine entry of these metrics progresses on (project scope, Routines): a rep ladder for WEIGHT + REPS,
// a time ladder for WEIGHT + TIME, none for REPS or TIME (± one step).
export function ladderUnitOf(metrics: TrackedMetrics): LadderUnit | null {
  switch (metrics) {
    case 'WEIGHT_REPS':
      return 'reps';
    case 'WEIGHT_TIME':
      return 'seconds';
    default:
      return null;
  }
}

// A new entry's ladder: the mockup's 8 / 10 / 12 reps, and the scope's 30 / 45 / 60 s.
const newRungs: Record<LadderUnit, readonly number[]> = {
  reps: [8, 10, 12],
  seconds: [30, 45, 60],
};

export function newLadderFor(metrics: TrackedMetrics): Ladder | null {
  const unit = ladderUnitOf(metrics);
  return unit ? { unit, rungs: newRungs[unit] } : null;
}

// The message under a ladder left without a rung: its exercise's metrics changed since the entry was saved.
export const ladderRequiredKey: Record<LadderUnit, string> = {
  reps: 'routines.ladderRequired',
  seconds: 'routines.timeLadderRequired',
};

// The request's two ladder fields: the one the ladder's unit fills, null for the other (the API refuses both).
export function ladderFields(ladder: Ladder | null): Pick<RoutineEntryRequest, 'repLadder' | 'timeLadder'> {
  return {
    repLadder: ladder?.unit === 'reps' ? [...ladder.rungs] : null,
    timeLadder: ladder?.unit === 'seconds' ? [...ladder.rungs] : null,
  };
}
