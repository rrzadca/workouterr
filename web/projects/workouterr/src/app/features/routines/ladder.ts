import {
  RoutineEntryRequest,
  type RoutineEntryResponse,
  routineEntryRequestRepLadderItemMax,
  routineEntryRequestRepLadderMax,
  routineEntryRequestTimeLadderItemMax,
  routineEntryRequestTimeLadderMax,
  type TrackedMetrics,
} from '@workouterr/api-client';
import { tracksReps, tracksTime, tracksWeight } from '@workouterr/domain';
import { formatSeconds, parseSeconds, parseWholeNumber } from '../../core/utils/format';

// What a ladder's rungs count: reps (WEIGHT + REPS) or seconds (WEIGHT + TIME).
export type LadderUnit = 'reps' | 'seconds';

// A routine entry's ladder as the editors hold it: its unit is known even while it has no rung yet.
export interface Ladder {
  readonly unit: LadderUnit;
  readonly rungs: readonly number[];
}

// Everything that differs between the two ladders, in one place: the request field the ladder fills, a new entry's
// rungs (the mockup's 8 / 10 / 12 reps, the scope's 30 / 45 / 60 s), the message under a ladder left without a rung,
// and how `LadderEditor` checks, reads and writes a rung, with its texts (keys under `routines.`) and their values.
export const ladderUnits = {
  reps: {
    requestField: 'repLadder',
    newRungs: [8, 10, 12],
    requiredKey: 'routines.ladderRequired',
    ladderSchema: RoutineEntryRequest.shape.repLadder.unwrap().unwrap(),
    parse: parseWholeNumber,
    format: (reps: number) => String(reps),
    listKey: 'routines.ladder',
    addKey: 'routines.addRung',
    removeKey: 'routines.removeRung',
    invalidKey: 'routines.rungInvalid',
    limits: { maxReps: routineEntryRequestRepLadderItemMax, maxRungs: routineEntryRequestRepLadderMax },
  },
  seconds: {
    requestField: 'timeLadder',
    newRungs: [30, 45, 60],
    requiredKey: 'routines.timeLadderRequired',
    ladderSchema: RoutineEntryRequest.shape.timeLadder.unwrap().unwrap(),
    parse: parseSeconds,
    format: formatSeconds,
    listKey: 'routines.timeLadder',
    addKey: 'routines.addTimeRung',
    removeKey: 'routines.removeTimeRung',
    invalidKey: 'routines.timeRungInvalid',
    limits: { maxMinutes: routineEntryRequestTimeLadderItemMax / 60, maxRungs: routineEntryRequestTimeLadderMax },
  },
} as const satisfies Record<LadderUnit, Record<string, unknown> & { requestField: 'repLadder' | 'timeLadder' }>;

const allUnits = Object.keys(ladderUnits) as LadderUnit[];

// The ladder a routine entry of these metrics progresses on (project scope, Routines): a weighted exercise climbs the
// other value it tracks (reps, or time in seconds); one without weight has none (± one step).
export function ladderUnitOf(metrics: TrackedMetrics): LadderUnit | null {
  if (!tracksWeight(metrics)) {
    return null;
  }
  if (tracksReps(metrics)) {
    return 'reps';
  }
  return tracksTime(metrics) ? 'seconds' : null;
}

export function newLadderFor(metrics: TrackedMetrics): Ladder | null {
  const unit = ladderUnitOf(metrics);
  return unit ? { unit, rungs: ladderUnits[unit].newRungs } : null;
}

// A stored entry's ladder of the given unit: its stored rungs, none when the entry was saved with the other ladder (its
// exercise's metrics changed since). Without a unit, the ladder that was stored, if any.
export function storedLadder(
  entry: RoutineEntryResponse,
  unit: LadderUnit | null = storedUnitOf(entry),
): Ladder | null {
  return unit ? { unit, rungs: entry[ladderUnits[unit].requestField] ?? [] } : null;
}

function storedUnitOf(entry: RoutineEntryResponse): LadderUnit | null {
  return allUnits.find((unit) => entry[ladderUnits[unit].requestField]) ?? null;
}

export function withRungs(ladder: Ladder, rungs: readonly number[]): Ladder {
  return { unit: ladder.unit, rungs };
}

// A ladder its entry needs but that has no rung yet: saving waits until one is added.
export function isEmptyLadder(ladder: Ladder | null) {
  return ladder !== null && ladder.rungs.length === 0;
}

// The request's two ladder fields: the one the ladder's unit fills, null for the other (the API refuses both).
export function ladderFields(ladder: Ladder | null): Pick<RoutineEntryRequest, 'repLadder' | 'timeLadder'> {
  const fields: Pick<RoutineEntryRequest, 'repLadder' | 'timeLadder'> = { repLadder: null, timeLadder: null };
  if (ladder) {
    fields[ladderUnits[ladder.unit].requestField] = [...ladder.rungs];
  }
  return fields;
}
