import {
  sessionExerciseRequestSetsMax,
  sessionRequestExercisesMax,
  type ExerciseSetResponse,
  type ProgressionMark,
  type SessionExerciseResponse,
  type SessionRequest,
  type SessionResponse,
  type SessionStartEntryResponse,
  type SessionStartResponse,
  type TrackedMetrics,
} from '@workouterr/api-client';
import { preSelectMark } from '@workouterr/domain';

// The live session is held as the API answers it (`SessionResponse`): what the screen shows and what each save sends
// are the same data, and a session loaded after a reload needs no conversion. These are the changes logging makes, as
// pure functions that return a new session (signals compare by reference).

// The values of a set or of a target, in the exercise's tracked metrics; the others stay null.
export type SetValues = Pick<ExerciseSetResponse, 'weight' | 'reps' | 'timeSeconds'>;

// The values each tracked metric needs.
const metricFields: Record<TrackedMetrics, readonly (keyof SetValues)[]> = {
  WEIGHT_REPS: ['weight', 'reps'],
  REPS: ['reps'],
  TIME: ['timeSeconds'],
};

export interface StartSessionOptions {
  readonly newId?: () => string;
  readonly planEntryId?: string | null;
}

// A new session of the routine, in its entries' order: each entry's target is the prefill the API worked out, and
// every set starts from it. An entry without history has no target and empty sets: the user fills in the first set and
// every set copies it (`targetSetId`), so no set is logged from a guessed value. Every ID is made here, so retried
// saves never create duplicates (`newId`, replaced by specs for predictable IDs). Version 0: never saved.
// `planEntryId` is the active plan's entry the session is done for (the rotation's choice for the routine), or null
// outside a plan; the API copies the plan's name.
export function startSession(
  start: SessionStartResponse,
  startedAt: string,
  timeZone: string,
  { newId = () => crypto.randomUUID(), planEntryId = null }: StartSessionOptions = {},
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
    planEntryId,
    exercises: start.entries.map((entry) => routineExercise(entry, newId)),
  };
}

// A routine entry's exercise as a session starts it: the prefilled target, and the entry's sets copying it.
function routineExercise(entry: SessionStartEntryResponse, newId: () => string): SessionExerciseResponse {
  const target = targetOf(entry);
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
    sets: setsOf(target, entry.sets, newId),
  };
}

function setsOf(target: SetValues, count: number, newId: () => string): ExerciseSetResponse[] {
  return Array.from({ length: count }, () => ({ id: newId(), ...target, loggedAt: null }));
}

// Whether every tracked metric has a value: a set can be logged, a target summed up, only then.
export function hasValues(values: SetValues, metrics: TrackedMetrics) {
  return metricFields[metrics].every((field) => values[field] !== null);
}

// What holds a target: a session exercise, or what one starts from (a routine entry's start data, the prefill of a
// swapped or extra exercise).
export type TargetSource = Pick<SessionExerciseResponse, 'targetWeight' | 'targetReps' | 'targetTimeSeconds'>;

export function targetOf(source: TargetSource): SetValues {
  return { weight: source.targetWeight, reps: source.targetReps, timeSeconds: source.targetTimeSeconds };
}

// Only the values: a set passed in carries its ID and log time, which no other set may copy.
function valuesOf(values: SetValues): SetValues {
  return { weight: values.weight, reps: values.reps, timeSeconds: values.timeSeconds };
}

// The set whose values are the target (project scope, Session tracking → Prefill): without history (what the exercise
// started from had no target) the first set, until a set of the exercise is logged; null otherwise. `prefill` is
// undefined when the start data is gone (an entry removed from the routine since): the exercise's own target stands in
// for it then, so only an empty one is set from the first set.
export function targetSetId(exercise: SessionExerciseResponse, prefill: TargetSource | undefined): string | null {
  const prefilled = targetOf(prefill ?? exercise);
  const hasHistory = prefilled.weight !== null || prefilled.reps !== null || prefilled.timeSeconds !== null;
  return hasHistory || hasLoggedSet(exercise) ? null : (exercise.sets[0]?.id ?? null);
}

// A new target changes the sets not yet logged; logged ones keep what was done (project scope, Session tracking).
export function changeTarget(session: SessionResponse, exerciseId: string, target: SetValues): SessionResponse {
  const values = valuesOf(target);
  return changeExercise(session, exerciseId, (exercise) => ({
    ...exercise,
    targetWeight: values.weight,
    targetReps: values.reps,
    targetTimeSeconds: values.timeSeconds,
    sets: exercise.sets.map((set) => (set.loggedAt === null ? { ...set, ...values } : set)),
  }));
}

// One set's values; the target and the other sets stay (one bad set doesn't change the plan).
export function changeSet(
  session: SessionResponse,
  exerciseId: string,
  setId: string,
  values: SetValues,
): SessionResponse {
  return changeSets(session, exerciseId, setId, (set) => ({ ...set, ...valuesOf(values) }));
}

// A set changed on the card: the target's, which every set not logged copies, while it is the target's set
// (`targetSetId`); otherwise that set's alone.
export function changeSetOrTarget(
  session: SessionResponse,
  exerciseId: string,
  setId: string,
  values: SetValues,
  prefill: TargetSource | undefined,
): SessionResponse {
  const exercise = session.exercises.find((candidate) => candidate.id === exerciseId);
  return exercise && setId === targetSetId(exercise, prefill)
    ? changeTarget(session, exerciseId, values)
    : changeSet(session, exerciseId, setId, values);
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

// Mid-session changes (project scope, Session tracking → Mid-session changes). Each one that would throw logged sets
// away (skip, swap, remove) is refused while the exercise has one: undo those sets first. The screen offers a change
// only when its `can…` says so; the change itself leaves the session as it was otherwise.

export function hasLoggedSet(exercise: SessionExerciseResponse) {
  return exercise.sets.some((set) => set.loggedAt !== null);
}

export function canAddSet(exercise: SessionExerciseResponse) {
  return exercise.sets.length > 0 && exercise.sets.length < sessionExerciseRequestSetsMax;
}

// One more set for today only (the next session has the routine's count), starting from the target.
export function addSet(session: SessionResponse, exerciseId: string, newId: () => string = () => crypto.randomUUID()) {
  return changeExercise(session, exerciseId, (exercise) =>
    canAddSet(exercise) ? { ...exercise, sets: [...exercise.sets, ...setsOf(targetOf(exercise), 1, newId)] } : exercise,
  );
}

// The set `removeSet` takes away: the last one not logged. An exercise keeps at least one set (skip it instead).
function removableSet(exercise: SessionExerciseResponse) {
  return exercise.sets.length > 1 ? [...exercise.sets].reverse().find((set) => set.loggedAt === null) : undefined;
}

export function canRemoveSet(exercise: SessionExerciseResponse) {
  return removableSet(exercise) !== undefined;
}

export function removeSet(session: SessionResponse, exerciseId: string) {
  return changeExercise(session, exerciseId, (exercise) => {
    const removed = removableSet(exercise);
    return removed ? { ...exercise, sets: exercise.sets.filter((set) => set !== removed) } : exercise;
  });
}

// A skipped exercise has no sets: nothing was done, so the next session prefills from the last time it was.
export function isSkipped(exercise: SessionExerciseResponse) {
  return exercise.sets.length === 0;
}

export function canSkip(exercise: SessionExerciseResponse) {
  return exercise.kind === 'ROUTINE' && !isSkipped(exercise) && !hasLoggedSet(exercise);
}

export function skipExercise(session: SessionResponse, exerciseId: string) {
  return changeExercise(session, exerciseId, (exercise) => (canSkip(exercise) ? { ...exercise, sets: [] } : exercise));
}

// Back from skipped: the routine's number of sets (one when the entry is gone from the routine since), from the target.
export function restoreExercise(
  session: SessionResponse,
  exerciseId: string,
  setCount: number,
  newId: () => string = () => crypto.randomUUID(),
) {
  return changeExercise(session, exerciseId, (exercise) =>
    isSkipped(exercise) ? { ...exercise, sets: setsOf(targetOf(exercise), Math.max(1, setCount), newId) } : exercise,
  );
}

// The exercise a swapped or extra one starts as: its target is the prefill (the last time it was done anywhere,
// else none), and the sets copy it.
export interface AddedExercise {
  exerciseId: string;
  exerciseName: string;
  target: SetValues;
}

export function canSwap(exercise: SessionExerciseResponse) {
  return exercise.kind !== 'EXTRA' && !isSkipped(exercise) && !hasLoggedSet(exercise);
}

// Another exercise in a routine entry's place, as many sets as it had. It keeps the entry it replaces (whose rest time
// it uses), but none of the replaced exercise's target, mark or note; its row is new, since a stored one keeps its
// exercise. Swapping a swapped exercise again replaces the swap.
export function swapExercise(
  session: SessionResponse,
  exerciseId: string,
  replacement: AddedExercise,
  newId: () => string = () => crypto.randomUUID(),
) {
  return changeExercise(session, exerciseId, (exercise) =>
    canSwap(exercise)
      ? {
          ...addedExercise(replacement, exercise.sets.length, newId),
          kind: 'SWAPPED',
          routineEntryId: exercise.routineEntryId,
        }
      : exercise,
  );
}

export function canUndoSwap(exercise: SessionExerciseResponse) {
  return exercise.kind === 'SWAPPED' && !hasLoggedSet(exercise);
}

// The routine entry's own exercise back in a swap's place, as the session would have started it.
export function undoSwap(
  session: SessionResponse,
  exerciseId: string,
  entry: SessionStartEntryResponse,
  newId: () => string = () => crypto.randomUUID(),
) {
  return changeExercise(session, exerciseId, (exercise) =>
    canUndoSwap(exercise) && exercise.routineEntryId === entry.routineEntryId
      ? routineExercise(entry, newId)
      : exercise,
  );
}

export function canAddExercise(session: SessionResponse) {
  return session.exercises.length < sessionRequestExercisesMax;
}

// An extra exercise at the end of the session.
export function addExtraExercise(
  session: SessionResponse,
  added: AddedExercise,
  setCount: number,
  newId: () => string = () => crypto.randomUUID(),
): SessionResponse {
  if (!canAddExercise(session)) {
    return session;
  }
  return { ...session, exercises: [...session.exercises, { ...addedExercise(added, setCount, newId), kind: 'EXTRA' }] };
}

export function canRemoveExercise(exercise: SessionExerciseResponse) {
  return exercise.kind === 'EXTRA' && !hasLoggedSet(exercise);
}

export function removeExercise(session: SessionResponse, exerciseId: string): SessionResponse {
  return {
    ...session,
    exercises: session.exercises.filter((exercise) => exercise.id !== exerciseId || !canRemoveExercise(exercise)),
  };
}

function addedExercise(
  added: AddedExercise,
  setCount: number,
  newId: () => string,
): Omit<SessionExerciseResponse, 'kind'> {
  return {
    id: newId(),
    exerciseId: added.exerciseId,
    exerciseName: added.exerciseName,
    routineEntryId: null,
    targetWeight: added.target.weight,
    targetReps: added.target.reps,
    targetTimeSeconds: added.target.timeSeconds,
    mark: null,
    note: null,
    sets: setsOf(added.target, Math.max(1, setCount), newId),
  };
}

// The same session under new IDs (its exercises and sets too), never saved: what a device keeps when the API no longer
// takes its own copy (discarded elsewhere, or finished elsewhere with other sets), saved as a session of its own.
export function asNewSession(
  session: SessionResponse,
  newId: () => string = () => crypto.randomUUID(),
): SessionResponse {
  return {
    ...session,
    id: newId(),
    version: 0,
    exercises: session.exercises.map((exercise) => ({
      ...exercise,
      id: newId(),
      sets: exercise.sets.map((set) => ({ ...set, id: newId() })),
    })),
  };
}

// The time a session found in progress elsewhere is finished at when this device keeps its own: its last logged set
// (as for a forgotten session); null when it has none, as an empty session is discarded instead.
export function lastLoggedAt(session: SessionResponse) {
  const times = session.exercises
    .flatMap((exercise) => exercise.sets)
    .flatMap((set) => (set.loggedAt ? [Date.parse(set.loggedAt)] : []));
  return times.length === 0 ? null : new Date(Math.max(...times)).toISOString();
}

// The note as typed; a save sends it trimmed (and none when blank).
export function changeNote(session: SessionResponse, exerciseId: string, note: string) {
  return changeExercise(session, exerciseId, (exercise) => ({ ...exercise, note }));
}

// Only a routine entry's exercise has a mark; a swapped or extra one carries its target over unchanged.
export function changeMark(session: SessionResponse, exerciseId: string, mark: ProgressionMark) {
  return changeExercise(session, exerciseId, (exercise) =>
    exercise.kind === 'ROUTINE' ? { ...exercise, mark } : exercise,
  );
}

// The pre-selected mark (`preSelectMark`, the domain rule) on every routine entry's exercise whose mark the user
// hasn't chosen: increase once each of the routine's sets met the target, else keep. `entries` is the routine's start
// data by entry ID (its number of sets and the exercise's metrics); an exercise whose entry is gone from the routine
// since keeps its mark.
export function preSelectMarks(
  session: SessionResponse,
  entries: ReadonlyMap<string, SessionStartEntryResponse>,
  chosenMarks: ReadonlySet<string>,
): SessionResponse {
  let changed = false;
  const exercises = session.exercises.map((exercise) => {
    const entry = routineEntryOf(exercise, entries);
    if (!entry || chosenMarks.has(exercise.id)) {
      return exercise;
    }
    const mark = preSelectedMark(exercise, entry);
    if (mark === exercise.mark) {
      return exercise;
    }
    changed = true;
    return { ...exercise, mark };
  });
  return changed ? { ...session, exercises } : session;
}

// The exercises whose stored mark isn't what pre-select gives: the user chose them (a session loaded after a reload,
// where only the marks are known). A chosen mark that matches pre-select can't be told apart, and follows it again.
export function chosenMarksOf(session: SessionResponse, entries: ReadonlyMap<string, SessionStartEntryResponse>) {
  return new Set(
    session.exercises
      .filter((exercise) => {
        const entry = routineEntryOf(exercise, entries);
        return entry !== undefined && exercise.mark !== null && exercise.mark !== preSelectedMark(exercise, entry);
      })
      .map((exercise) => exercise.id),
  );
}

// The start data of a routine entry's own exercise (not of a swap, which has no mark).
function routineEntryOf(exercise: SessionExerciseResponse, entries: ReadonlyMap<string, SessionStartEntryResponse>) {
  return exercise.kind === 'ROUTINE' && exercise.routineEntryId ? entries.get(exercise.routineEntryId) : undefined;
}

function preSelectedMark(exercise: SessionExerciseResponse, entry: SessionStartEntryResponse): ProgressionMark {
  const target = targetOf(exercise);
  // Without a target no set could be logged.
  if (!hasValues(target, entry.metrics)) {
    return 'KEEP';
  }
  return preSelectMark(
    entry.metrics,
    withoutNulls(target),
    entry.sets,
    exercise.sets.map((set) => ({ ...withoutNulls(set), logged: set.loggedAt !== null })),
  );
}

// The domain library's values leave a missing metric out rather than null.
function withoutNulls(values: SetValues) {
  return {
    weight: values.weight ?? undefined,
    reps: values.reps ?? undefined,
    timeSeconds: values.timeSeconds ?? undefined,
  };
}

// What a save sends: the whole session, based on the version the last answer carried. Names are left out: the API
// copies them itself.
export function toSessionRequest(session: SessionResponse): SessionRequest {
  return {
    version: session.version,
    startedAt: session.startedAt,
    timeZone: session.timeZone,
    routineId: session.routineId,
    planEntryId: session.planEntryId,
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
      // The app trims what it sends (project scope, Limits), so only another client is refused for spaces.
      note: exercise.note?.trim() || null,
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
