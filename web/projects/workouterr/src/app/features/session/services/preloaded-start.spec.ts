import type {
  PreloadSessionExerciseResponse,
  PreloadSessionResponse,
  SessionPreloadResponse,
  SessionResponse,
} from '@workouterr/api-client';
import { asPreloadSession, preloadedPrefill, preloadedStart } from './preloaded-start';

const squatId = '1d0c7a52-0b8e-4a55-9b3e-5b1f8f0a1a01';
const pullUpId = '1d0c7a52-0b8e-4a55-9b3e-5b1f8f0a1a02';
const legsId = '7a1c2b3d-0000-4000-8000-000000000001';
const squatEntryId = '7a1c2b3d-0000-4000-8000-0000000000e1';
// The same exercise again, as a second entry with no history of its own.
const backOffEntryId = '7a1c2b3d-0000-4000-8000-0000000000e2';

const preload: SessionPreloadResponse = {
  routines: [
    {
      id: legsId,
      name: 'Legs',
      description: null,
      isArchived: false,
      entries: [
        { id: squatEntryId, exerciseId: squatId, sets: 3, restSeconds: 120, repLadder: [8, 10, 12] },
        { id: backOffEntryId, exerciseId: squatId, sets: 2, restSeconds: 90, repLadder: [12] },
      ],
    },
  ],
  exercises: [
    {
      id: squatId,
      name: 'Squat',
      description: null,
      metrics: 'WEIGHT_REPS',
      weightStep: 2.5,
      timeStepSeconds: null,
      perSide: false,
      muscleGroups: ['LEGS'],
      isArchived: false,
    },
    {
      id: pullUpId,
      name: 'Pull-up',
      description: null,
      metrics: 'REPS',
      weightStep: null,
      timeStepSeconds: null,
      perSide: false,
      muscleGroups: ['BACK'],
      isArchived: false,
    },
  ],
  activePlan: null,
  history: [],
};

function pastSquat(changes: Partial<PreloadSessionExerciseResponse> = {}): PreloadSessionExerciseResponse {
  return {
    id: '2a000000-0000-4000-8000-000000000001',
    exerciseId: squatId,
    kind: 'ROUTINE',
    routineEntryId: squatEntryId,
    targetWeight: 40,
    targetReps: 12,
    targetTimeSeconds: null,
    mark: 'INCREASE',
    strategy: { metrics: 'WEIGHT_REPS', repLadder: [8, 10, 12], weightStep: 2.5, timeStepSeconds: null },
    note: 'Deep.',
    sets: [{ weight: 40, reps: 12, timeSeconds: null }],
    ...changes,
  };
}

function pastSession(
  id: string,
  startedAt: string,
  exercises: PreloadSessionExerciseResponse[],
): PreloadSessionResponse {
  return { id, startedAt, timeZone: 'Europe/Warsaw', routineName: 'Legs', exercises };
}

describe('preloadedStart', () => {
  it('has no target and no previous numbers without history', () => {
    const start = preloadedStart(preload, legsId, []);

    expect(start?.routineName).toBe('Legs');
    expect(start?.entries[0]).toEqual({
      routineEntryId: squatEntryId,
      exerciseId: squatId,
      exerciseName: 'Squat',
      metrics: 'WEIGHT_REPS',
      sets: 3,
      restSeconds: 120,
      targetWeight: null,
      targetReps: null,
      targetTimeSeconds: null,
      previous: null,
    });
  });

  it("applies the entry's last mark, and gives an entry without history the exercise's last time", () => {
    const history = [pastSession('3b000000-0000-4000-8000-000000000001', '2026-11-20T17:00:00Z', [pastSquat()])];

    const start = preloadedStart({ ...preload, history }, legsId, []);

    // 40 × 12 is the ladder's top: increase adds the step and goes back to its bottom.
    expect(start?.entries[0]).toMatchObject({ targetWeight: 42.5, targetReps: 8 });
    expect(start?.entries[0].previous).toEqual({
      sessionId: '3b000000-0000-4000-8000-000000000001',
      startedAt: '2026-11-20T17:00:00Z',
      timeZone: 'Europe/Warsaw',
      routineName: 'Legs',
      isFromThisEntry: true,
      note: 'Deep.',
      sets: [{ weight: 40, reps: 12, timeSeconds: null }],
    });
    expect(start?.entries[1]).toMatchObject({ targetWeight: 42.5, targetReps: 8 });
    expect(start?.entries[1].previous?.isFromThisEntry).toBe(false);
  });

  it('starts from a session finished on this device, newer than the preload', () => {
    const history = [pastSession('3b000000-0000-4000-8000-000000000001', '2026-11-20T17:00:00Z', [pastSquat()])];
    const finishedHere: SessionResponse = {
      id: '3b000000-0000-4000-8000-000000000002',
      version: 0,
      startedAt: '2026-11-22T17:00:00Z',
      timeZone: 'Europe/Warsaw',
      finishedAt: '2026-11-22T18:00:00Z',
      routineId: legsId,
      routineName: 'Legs',
      planName: null,
      planEntryId: null,
      exercises: [
        {
          id: '2a000000-0000-4000-8000-000000000002',
          exerciseId: squatId,
          exerciseName: 'Squat',
          kind: 'ROUTINE',
          routineEntryId: squatEntryId,
          targetWeight: 42.5,
          targetReps: 8,
          targetTimeSeconds: null,
          mark: 'INCREASE',
          note: null,
          sets: [
            {
              id: '4c000000-0000-4000-8000-000000000001',
              weight: 42.5,
              reps: 8,
              timeSeconds: null,
              loggedAt: '2026-11-22T17:05:00Z',
            },
            { id: '4c000000-0000-4000-8000-000000000002', weight: 42.5, reps: 8, timeSeconds: null, loggedAt: null },
          ],
        },
      ],
    };

    const start = preloadedStart({ ...preload, history }, legsId, [finishedHere]);

    expect(start?.entries[0]).toMatchObject({ targetWeight: 42.5, targetReps: 10 });
    expect(start?.entries[0].previous).toMatchObject({
      sessionId: finishedHere.id,
      sets: [{ weight: 42.5, reps: 8, timeSeconds: null }],
    });
  });

  it("is null for a routine the preload doesn't hold", () => {
    expect(preloadedStart(preload, '7a1c2b3d-0000-4000-8000-0000000000ff', [])).toBeNull();
  });
});

describe('preloadedPrefill', () => {
  it("starts a swapped or extra exercise from its last time anywhere, never from an entry's", () => {
    const pullUp = pastSquat({
      id: '2a000000-0000-4000-8000-000000000003',
      exerciseId: pullUpId,
      kind: 'EXTRA',
      routineEntryId: null,
      targetWeight: null,
      targetReps: 10,
      mark: null,
      strategy: null,
      sets: [{ weight: null, reps: 10, timeSeconds: null }],
    });
    const history = [pastSession('3b000000-0000-4000-8000-000000000001', '2026-11-20T17:00:00Z', [pullUp])];

    expect(preloadedPrefill({ ...preload, history }, pullUpId, [])).toMatchObject({
      exerciseId: pullUpId,
      targetWeight: null,
      targetReps: 10,
      targetTimeSeconds: null,
      previous: { isFromThisEntry: false, sets: [{ weight: null, reps: 10, timeSeconds: null }] },
    });
  });

  it("is null for an exercise the preload doesn't hold", () => {
    expect(preloadedPrefill(preload, '1d0c7a52-0b8e-4a55-9b3e-5b1f8f0a1aff', [])).toBeNull();
  });
});

describe('asPreloadSession', () => {
  it("keeps the done exercises, and drops a mark whose entry the preload doesn't hold", () => {
    const session: SessionResponse = {
      id: '3b000000-0000-4000-8000-000000000002',
      version: 3,
      startedAt: '2026-11-22T17:00:00Z',
      timeZone: 'Europe/Warsaw',
      finishedAt: '2026-11-22T18:00:00Z',
      routineId: legsId,
      routineName: 'Legs',
      planName: null,
      planEntryId: null,
      exercises: [
        {
          id: '2a000000-0000-4000-8000-000000000004',
          exerciseId: squatId,
          exerciseName: 'Squat',
          kind: 'ROUTINE',
          // Removed from the routine since.
          routineEntryId: '7a1c2b3d-0000-4000-8000-0000000000e9',
          targetWeight: 40,
          targetReps: 8,
          targetTimeSeconds: null,
          mark: 'INCREASE',
          note: null,
          sets: [
            {
              id: '4c000000-0000-4000-8000-000000000003',
              weight: 40,
              reps: 8,
              timeSeconds: null,
              loggedAt: '2026-11-22T17:05:00Z',
            },
          ],
        },
        {
          id: '2a000000-0000-4000-8000-000000000005',
          exerciseId: squatId,
          exerciseName: 'Squat',
          kind: 'ROUTINE',
          routineEntryId: backOffEntryId,
          targetWeight: 30,
          targetReps: 12,
          targetTimeSeconds: null,
          mark: 'KEEP',
          note: null,
          // Skipped.
          sets: [],
        },
      ],
    };

    const preloaded = asPreloadSession(session, preload);

    expect(preloaded.exercises).toHaveLength(1);
    expect(preloaded.exercises[0]).toMatchObject({ mark: null, strategy: null, targetWeight: 40 });
  });
});
