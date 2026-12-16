import type {
  ExercisePrefillResponse,
  PreloadSessionExerciseResponse,
  PreloadSessionResponse,
  PreviousNumbersResponse,
  SessionPreloadResponse,
  SessionResponse,
  SessionStartResponse,
} from '@workouterr/api-client';
import { findPrefill, type PastSession, type Target } from '@workouterr/domain';

// What a session starts from, worked out on the device from the preload (project scope, Non-functional requirements →
// flaky connectivity), so starting needs no connection: the same answers as `GET /api/sessions/start/{routineId}` and
// `GET /api/sessions/prefill/{exerciseId}`, through the domain library's `findPrefill` (the API's `PrefillRules.Find`).
// The history is the preload's plus the sessions finished on this device since (`finishedHere`), so a second session
// done offline starts from the first one's targets and marks.

// The routine's start data; null when the preload doesn't hold the routine (archived since, or the preload is older
// than it): the API answers then.
export function preloadedStart(
  preload: SessionPreloadResponse,
  routineId: string,
  finishedHere: readonly SessionResponse[],
): SessionStartResponse | null {
  const routine = preload.routines.find((candidate) => candidate.id === routineId);
  const exercises = new Map(preload.exercises.map((exercise) => [exercise.id, exercise]));
  if (!routine || routine.entries.some((entry) => !exercises.has(entry.exerciseId))) {
    return null;
  }
  const history = historyOf(preload, finishedHere);
  return {
    routineId: routine.id,
    routineName: routine.name,
    entries: routine.entries.map((entry) => {
      const exercise = exercises.get(entry.exerciseId)!;
      const prefill = history.find(entry.exerciseId, entry.id);
      return {
        routineEntryId: entry.id,
        exerciseId: exercise.id,
        exerciseName: exercise.name,
        metrics: exercise.metrics,
        sets: entry.sets,
        restSeconds: entry.restSeconds,
        ...targetFields(prefill?.target),
        previous: prefill ? history.previous(prefill.sessionExerciseId, entry.id) : null,
      };
    }),
  };
}

// What a swapped or extra exercise starts from: its last time in any session. Null when the preload doesn't hold the
// exercise.
export function preloadedPrefill(
  preload: SessionPreloadResponse,
  exerciseId: string,
  finishedHere: readonly SessionResponse[],
): ExercisePrefillResponse | null {
  if (!preload.exercises.some((exercise) => exercise.id === exerciseId)) {
    return null;
  }
  const history = historyOf(preload, finishedHere);
  const prefill = history.find(exerciseId, undefined);
  return {
    exerciseId,
    ...targetFields(prefill?.target),
    previous: prefill ? history.previous(prefill.sessionExerciseId, null) : null,
  };
}

// A session finished on this device, as the preload's history would hold it: its exercises with a logged set and a
// target (the only ones prefill reads), each routine exercise with its entry's strategy as the preloaded routine holds
// it. An entry the preload no longer holds (removed or archived since) has no strategy, so its mark can't be applied:
// its target carries over.
export function asPreloadSession(session: SessionResponse, preload: SessionPreloadResponse): PreloadSessionResponse {
  const entries = new Map(preload.routines.flatMap((routine) => routine.entries).map((entry) => [entry.id, entry]));
  const exercises = new Map(preload.exercises.map((exercise) => [exercise.id, exercise]));
  return {
    id: session.id,
    startedAt: session.startedAt,
    timeZone: session.timeZone,
    routineName: session.routineName,
    exercises: session.exercises
      .map((exercise): PreloadSessionExerciseResponse => {
        const entry =
          exercise.kind === 'ROUTINE' && exercise.routineEntryId ? entries.get(exercise.routineEntryId) : undefined;
        const details = exercises.get(exercise.exerciseId);
        const strategy =
          entry && details
            ? {
                metrics: details.metrics,
                repLadder: entry.repLadder,
                weightStep: details.weightStep,
                timeStepSeconds: details.timeStepSeconds,
              }
            : null;
        return {
          id: exercise.id,
          exerciseId: exercise.exerciseId,
          kind: exercise.kind,
          routineEntryId: exercise.routineEntryId,
          targetWeight: exercise.targetWeight,
          targetReps: exercise.targetReps,
          targetTimeSeconds: exercise.targetTimeSeconds,
          mark: strategy ? exercise.mark : null,
          strategy,
          note: exercise.note,
          sets: exercise.sets
            .filter((set) => set.loggedAt !== null)
            .map((set) => ({ weight: set.weight, reps: set.reps, timeSeconds: set.timeSeconds })),
        };
      })
      .filter((exercise) => exercise.sets.length > 0 && targetOf(exercise) !== undefined),
  };
}

// The history prefill reads, and the previous numbers of what it finds.
function historyOf(preload: SessionPreloadResponse, finishedHere: readonly SessionResponse[]) {
  const sessions = [...finishedHere.map((session) => asPreloadSession(session, preload)), ...preload.history];
  const sources = new Map(
    sessions.flatMap((session) => session.exercises.map((exercise) => [exercise.id, { session, exercise }] as const)),
  );
  const pastSessions: PastSession[] = sessions.map((session) => ({
    startedAt: session.startedAt,
    exercises: session.exercises.map((exercise) => ({
      id: exercise.id,
      exerciseId: exercise.exerciseId,
      kind: exercise.kind,
      target: targetOf(exercise),
      loggedSets: exercise.sets.length,
      routineEntryId: exercise.routineEntryId ?? undefined,
      strategy: exercise.strategy
        ? {
            metrics: exercise.strategy.metrics,
            repLadder: exercise.strategy.repLadder ?? undefined,
            weightStep: exercise.strategy.weightStep ?? undefined,
            timeStepSeconds: exercise.strategy.timeStepSeconds ?? undefined,
          }
        : undefined,
      mark: exercise.mark ?? undefined,
    })),
  }));
  return {
    find: (exerciseId: string, routineEntryId: string | undefined) =>
      findPrefill(exerciseId, routineEntryId, pastSessions),
    // As the API's `ToPreviousNumbers`: from this entry only when it was done as this entry (not swapped in for it).
    previous: (sessionExerciseId: string, routineEntryId: string | null): PreviousNumbersResponse => {
      const { session, exercise } = sources.get(sessionExerciseId)!;
      return {
        sessionId: session.id,
        startedAt: session.startedAt,
        timeZone: session.timeZone,
        routineName: session.routineName,
        isFromThisEntry:
          routineEntryId !== null && exercise.kind === 'ROUTINE' && exercise.routineEntryId === routineEntryId,
        note: exercise.note,
        sets: exercise.sets,
      };
    },
  };
}

function targetOf(exercise: PreloadSessionExerciseResponse): Target | undefined {
  const target: Target = {
    ...(exercise.targetWeight !== null && { weight: exercise.targetWeight }),
    ...(exercise.targetReps !== null && { reps: exercise.targetReps }),
    ...(exercise.targetTimeSeconds !== null && { timeSeconds: exercise.targetTimeSeconds }),
  };
  return Object.keys(target).length === 0 ? undefined : target;
}

function targetFields(target: Target | undefined) {
  return {
    targetWeight: target?.weight ?? null,
    targetReps: target?.reps ?? null,
    targetTimeSeconds: target?.timeSeconds ?? null,
  };
}
