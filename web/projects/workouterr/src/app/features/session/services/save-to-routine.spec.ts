import type { RoutineResponse, SessionExerciseResponse } from '@workouterr/api-client';
import { exercisesToOffer, routineWithSaved } from './save-to-routine';

const routine: RoutineResponse = {
  id: 'routine',
  name: 'Push day',
  description: 'Chest first.',
  isArchived: false,
  entries: [
    { id: 'bench-entry', exerciseId: 'bench', sets: 3, restSeconds: 120, repLadder: [8, 10, 12] },
    { id: 'plank-entry', exerciseId: 'plank', sets: 2, restSeconds: 60, repLadder: null },
  ],
};

function exercise(change: Partial<SessionExerciseResponse>): SessionExerciseResponse {
  return {
    id: 'row',
    exerciseId: 'dips',
    exerciseName: 'Dips',
    kind: 'EXTRA',
    routineEntryId: null,
    targetWeight: null,
    targetReps: 10,
    targetTimeSeconds: null,
    mark: null,
    note: null,
    sets: [{ id: 'set', weight: null, reps: 10, timeSeconds: null, loggedAt: '2026-11-28T17:05:00.000Z' }],
    ...change,
  };
}

describe('exercisesToOffer', () => {
  it('offers the swapped and extra exercises that were done', () => {
    const done = exercise({ id: 'done' });
    const notDone = exercise({ id: 'not-done', sets: [{ ...done.sets[0], loggedAt: null }] });
    const routineOne = exercise({ id: 'routine-one', kind: 'ROUTINE', routineEntryId: 'bench-entry' });

    expect(exercisesToOffer([routineOne, notDone, done])).toEqual([done]);
  });
});

describe('routineWithSaved', () => {
  it("keeps the entries, puts a swap in its entry's place and adds extras at the end", () => {
    const swap = exercise({ exerciseId: 'press', kind: 'SWAPPED', routineEntryId: 'bench-entry' });
    const extra = exercise({ exerciseId: 'dips' });

    const request = routineWithSaved(routine, [
      { exercise: extra, sets: 2, restSeconds: 90, repLadder: null },
      { exercise: swap, sets: 4, restSeconds: 150, repLadder: [6, 8] },
    ]);

    expect(request).toEqual({
      name: 'Push day',
      description: 'Chest first.',
      entries: [
        { exerciseId: 'press', sets: 4, restSeconds: 150, repLadder: [6, 8] },
        { id: 'plank-entry', exerciseId: 'plank', sets: 2, restSeconds: 60, repLadder: null },
        { exerciseId: 'dips', sets: 2, restSeconds: 90, repLadder: null },
      ],
    });
  });

  it('adds a swap at the end when its entry is gone from the routine since', () => {
    const swap = exercise({ exerciseId: 'press', kind: 'SWAPPED', routineEntryId: 'removed-entry' });

    const request = routineWithSaved(routine, [{ exercise: swap, sets: 3, restSeconds: 90, repLadder: [8] }]);

    expect(request.entries.map((entry) => entry.exerciseId)).toEqual(['bench', 'plank', 'press']);
  });
});
