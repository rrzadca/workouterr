import type {
  ExerciseSetResponse,
  SessionExerciseResponse,
  SessionRequest,
  SessionResponse,
  SessionStartEntryResponse,
  SessionStartResponse,
  TrackedMetrics,
} from '@workouterr/api-client';

// The live session is held as the API answers it (`SessionResponse`): what the screen shows and what each save sends
// are the same data, and a session loaded after a reload needs no conversion. These are the changes logging makes, as
// pure functions that return a new session (signals compare by reference).

// The values of a set or of a target, in the exercise's tracked metrics; the others stay null.
export type SetValues = Pick<ExerciseSetResponse, 'weight' | 'reps' | 'timeSeconds'>;

// Where a routine entry with no history starts (project scope, Session tracking → Prefill: the user enters the target
// once). Any values would do; these are a common start, adjusted with the target's steppers.
const firstTargets: Record<TrackedMetrics, SetValues> = {
  WEIGHT_REPS: { weight: 0, reps: 10, timeSeconds: null },
  REPS: { weight: null, reps: 10, timeSeconds: null },
  TIME: { weight: null, reps: null, timeSeconds: 30 },
};

// A new session of the routine, in its entries' order: each entry's target is the prefill the API worked out (or the
// first target, without history), and every set starts from it. Every ID is made here, so retried saves never create
// duplicates. Version 0: never saved.
export function startSession(
  start: SessionStartResponse,
  startedAt: string,
  timeZone: string,
  newId: () => string = () => crypto.randomUUID(),
): SessionResponse {
  return {
    id: newId(),
    version: 0,
    startedAt,
    timeZone,
    finishedAt: null,
    routineId: start.routineId,
    routineName: start.routineName,
    planName: null,
    exercises: start.entries.map((entry) => {
      const target = prefilledTarget(entry);
      return {
        id: newId(),
        exerciseId: entry.exerciseId,
        exerciseName: entry.exerciseName,
        kind: 'ROUTINE',
        routineEntryId: entry.routineEntryId,
        targetWeight: target.weight,
        targetReps: target.reps,
        targetTimeSeconds: target.timeSeconds,
        mark: null,
        note: null,
        sets: Array.from({ length: entry.sets }, () => ({ id: newId(), ...target, loggedAt: null })),
      };
    }),
  };
}

function prefilledTarget(entry: SessionStartEntryResponse): SetValues {
  const target = { weight: entry.targetWeight, reps: entry.targetReps, timeSeconds: entry.targetTimeSeconds };
  const known = target.weight !== null || target.reps !== null || target.timeSeconds !== null;
  return known ? target : firstTargets[entry.metrics];
}

export function targetOf(exercise: SessionExerciseResponse): SetValues {
  return { weight: exercise.targetWeight, reps: exercise.targetReps, timeSeconds: exercise.targetTimeSeconds };
}

// A new target changes the sets not yet logged; logged ones keep what was done (project scope, Session tracking).
export function changeTarget(session: SessionResponse, exerciseId: string, target: SetValues): SessionResponse {
  return changeExercise(session, exerciseId, (exercise) => ({
    ...exercise,
    targetWeight: target.weight,
    targetReps: target.reps,
    targetTimeSeconds: target.timeSeconds,
    sets: exercise.sets.map((set) => (set.loggedAt === null ? { ...set, ...target } : set)),
  }));
}

// One set's values; the target and the other sets stay (one bad set doesn't change the plan).
export function changeSet(
  session: SessionResponse,
  exerciseId: string,
  setId: string,
  values: SetValues,
): SessionResponse {
  return changeSets(session, exerciseId, setId, (set) => ({ ...set, ...values }));
}

// Logging keeps the set's values as what was done, at the given moment.
export function logSet(session: SessionResponse, exerciseId: string, setId: string, loggedAt: string) {
  return changeSets(session, exerciseId, setId, (set) => ({ ...set, loggedAt }));
}

export function unlogSet(session: SessionResponse, exerciseId: string, setId: string) {
  return changeSets(session, exerciseId, setId, (set) => ({ ...set, loggedAt: null }));
}

// The set to do next: the first one not logged, in the session's order. Null once every set is logged.
export function nextSet(session: SessionResponse): { exerciseId: string; setId: string } | null {
  for (const exercise of session.exercises) {
    const set = exercise.sets.find((candidate) => candidate.loggedAt === null);
    if (set) {
      return { exerciseId: exercise.id, setId: set.id };
    }
  }
  return null;
}

export function loggedSetCount(exercises: readonly SessionExerciseResponse[]) {
  return exercises.reduce((count, exercise) => count + exercise.sets.filter((set) => set.loggedAt !== null).length, 0);
}

export function setCount(exercises: readonly SessionExerciseResponse[]) {
  return exercises.reduce((count, exercise) => count + exercise.sets.length, 0);
}

// What a save sends: the whole session, based on the version the last answer carried. Names are left out: the API
// copies them itself.
export function toSessionRequest(session: SessionResponse): SessionRequest {
  return {
    version: session.version,
    startedAt: session.startedAt,
    timeZone: session.timeZone,
    routineId: session.routineId,
    finishedAt: session.finishedAt,
    exercises: session.exercises.map((exercise) => ({
      id: exercise.id,
      exerciseId: exercise.exerciseId,
      kind: exercise.kind,
      routineEntryId: exercise.routineEntryId,
      targetWeight: exercise.targetWeight,
      targetReps: exercise.targetReps,
      targetTimeSeconds: exercise.targetTimeSeconds,
      mark: exercise.mark,
      note: exercise.note,
      sets: exercise.sets.map((set) => ({
        id: set.id,
        weight: set.weight,
        reps: set.reps,
        timeSeconds: set.timeSeconds,
        loggedAt: set.loggedAt,
      })),
    })),
  };
}

function changeExercise(
  session: SessionResponse,
  exerciseId: string,
  change: (exercise: SessionExerciseResponse) => SessionExerciseResponse,
): SessionResponse {
  return {
    ...session,
    exercises: session.exercises.map((exercise) => (exercise.id === exerciseId ? change(exercise) : exercise)),
  };
}

function changeSets(
  session: SessionResponse,
  exerciseId: string,
  setId: string,
  change: (set: ExerciseSetResponse) => ExerciseSetResponse,
) {
  return changeExercise(session, exerciseId, (exercise) => ({
    ...exercise,
    sets: exercise.sets.map((set) => (set.id === setId ? change(set) : set)),
  }));
}
