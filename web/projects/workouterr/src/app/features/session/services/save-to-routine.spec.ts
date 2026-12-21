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
    { id: 'carry-entry', exerciseId: 'carry', sets: 3, restSeconds: 90, repLadder: null, timeLadder: [30, 45, 60] },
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
      { exercise: extra, sets: 2, restSeconds: 90, ladder: null },
      { exercise: swap, sets: 4, restSeconds: 150, ladder: { unit: 'reps', rungs: [6, 8] } },
    ]);

    expect(request).toEqual({
      name: 'Push day',
      description: 'Chest first.',
      entries: [
        { exerciseId: 'press', sets: 4, restSeconds: 150, repLadder: [6, 8], timeLadder: null },
        { id: 'plank-entry', exerciseId: 'plank', sets: 2, restSeconds: 60, repLadder: null, timeLadder: null },
        {
          id: 'carry-entry',
          exerciseId: 'carry',
          sets: 3,
          restSeconds: 90,
          repLadder: null,
          timeLadder: [30, 45, 60],
        },
        { exerciseId: 'dips', sets: 2, restSeconds: 90, repLadder: null, timeLadder: null },
      ],
    });
  });

  it('saves a weight + time extra with its time ladder', () => {
    const farmersWalk = exercise({
      exerciseId: 'farmers-walk',
      targetWeight: 24,
      targetReps: null,
      targetTimeSeconds: 45,
      sets: [{ id: 'set', weight: 24, reps: null, timeSeconds: 45, loggedAt: '2026-11-28T17:05:00.000Z' }],
    });

    const request = routineWithSaved(routine, [
      { exercise: farmersWalk, sets: 3, restSeconds: 120, ladder: { unit: 'seconds', rungs: [30, 45, 60] } },
    ]);

    expect(request.entries.at(-1)).toEqual({
      exerciseId: 'farmers-walk',
      sets: 3,
      restSeconds: 120,
      repLadder: null,
      timeLadder: [30, 45, 60],
    });
  });

  it('adds a swap at the end when its entry is gone from the routine since', () => {
    const swap = exercise({ exerciseId: 'press', kind: 'SWAPPED', routineEntryId: 'removed-entry' });

    const request = routineWithSaved(routine, [
      { exercise: swap, sets: 3, restSeconds: 90, ladder: { unit: 'reps', rungs: [8] } },
    ]);

    expect(request.entries.map((entry) => entry.exerciseId)).toEqual(['bench', 'plank', 'carry', 'press']);
  });
});
