import type { RoutineResponse, SessionExerciseResponse } from '@workouterr/api-client';
import { isNewToRoutine, routineWithSaved, setChangeOf } from './save-to-routine';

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

describe('isNewToRoutine', () => {
  it('is a swapped or extra exercise that was done', () => {
    const done = exercise({ id: 'done' });
    const notDone = exercise({ id: 'not-done', sets: [{ ...done.sets[0], loggedAt: null }] });
    const routineOne = exercise({ id: 'routine-one', kind: 'ROUTINE', routineEntryId: 'bench-entry' });

    expect([routineOne, notDone, done].filter(isNewToRoutine)).toEqual([done]);
  });
});

// Task 114. The routine has `routineSets` sets of bench press; the session holds `sets` of them, the first `logged` done.
function benchPress(sets: number, logged: number, change: Partial<SessionExerciseResponse> = {}) {
  return exercise({
    id: 'bench-row',
    exerciseId: 'bench',
    exerciseName: 'Bench press',
    kind: 'ROUTINE',
    routineEntryId: 'bench-entry',
    sets: Array.from({ length: sets }, (_, index) => ({
      id: `set-${index}`,
      weight: 40,
      reps: 10,
      timeSeconds: null,
      loggedAt: index < logged ? '2026-11-28T17:05:00.000Z' : null,
    })),
    ...change,
  });
}

describe('setChangeOf', () => {
  // AC-1 and AC-2
  it.each([
    { what: 'a set added and logged', routineSets: 3, sets: 4, logged: 4, offered: 4 },
    { what: 'two sets added, one of them logged', routineSets: 3, sets: 5, logged: 4, offered: 4 },
    { what: 'a set added and not logged', routineSets: 3, sets: 4, logged: 3, offered: null },
    { what: 'a set removed', routineSets: 3, sets: 2, logged: 2, offered: 2 },
    { what: 'a set removed and another not logged', routineSets: 3, sets: 2, logged: 1, offered: 2 },
    { what: 'a set only left unlogged', routineSets: 3, sets: 3, logged: 2, offered: null },
    { what: 'a set removed and none logged', routineSets: 3, sets: 2, logged: 0, offered: null },
    { what: 'a skipped exercise', routineSets: 3, sets: 0, logged: 0, offered: null },
    { what: "more than the routine's limit, from the limit", routineSets: 20, sets: 21, logged: 21, offered: null },
    { what: "more than the routine's limit, from below it", routineSets: 19, sets: 21, logged: 21, offered: 20 },
  ])('$what: offers $offered', ({ routineSets, sets, logged, offered }) => {
    const done = benchPress(sets, logged);

    expect(setChangeOf(done, routineSets)).toEqual(
      offered === null ? null : { exercise: done, routineSets, sets: offered },
    );
  });

  // AC-3
  it('leaves swapped and extra exercises to their own offer', () => {
    expect(setChangeOf(benchPress(4, 4, { kind: 'SWAPPED' }), 3)).toBeNull();
    expect(setChangeOf(benchPress(4, 4, { kind: 'EXTRA', routineEntryId: null }), 3)).toBeNull();
  });

  // AC-5: after a reload the start data no longer has the entry.
  it('offers nothing for an entry gone from the routine', () => {
    expect(setChangeOf(benchPress(4, 4), undefined)).toBeNull();
  });
});

describe('routineWithSaved', () => {
  // Task 114, AC-4
  it('saves a changed number of sets with a swap and an extra, keeping the rest of the entry', () => {
    const swap = exercise({ exerciseId: 'side-plank', kind: 'SWAPPED', routineEntryId: 'plank-entry' });
    const extra = exercise({ exerciseId: 'dips' });

    const request = routineWithSaved(
      routine,
      [
        { exercise: swap, sets: 2, restSeconds: 60, ladder: null },
        { exercise: extra, sets: 3, restSeconds: 90, ladder: null },
      ],
      [{ exercise: benchPress(4, 4), routineSets: 3, sets: 4 }],
    );

    expect(request.entries).toEqual([
      { id: 'bench-entry', exerciseId: 'bench', sets: 4, restSeconds: 120, repLadder: [8, 10, 12], timeLadder: null },
      { exerciseId: 'side-plank', sets: 2, restSeconds: 60, repLadder: null, timeLadder: null },
      { id: 'carry-entry', exerciseId: 'carry', sets: 3, restSeconds: 90, repLadder: null, timeLadder: [30, 45, 60] },
      { exerciseId: 'dips', sets: 3, restSeconds: 90, repLadder: null, timeLadder: null },
    ]);
  });

  // Task 114, AC-5
  it('leaves out a set change whose entry is gone from the routine since', () => {
    const gone = benchPress(4, 4, { routineEntryId: 'removed-entry' });

    const request = routineWithSaved(
      routine,
      [{ exercise: exercise({ exerciseId: 'dips' }), sets: 3, restSeconds: 90, ladder: null }],
      [{ exercise: gone, routineSets: 3, sets: 4 }],
    );

    expect(request.entries.map(({ exerciseId, sets }) => [exerciseId, sets])).toEqual([
      ['bench', 3],
      ['plank', 2],
      ['carry', 3],
      ['dips', 3],
    ]);
  });

  it("keeps the entries, puts a swap in its entry's place and adds extras at the end", () => {
    const swap = exercise({ exerciseId: 'press', kind: 'SWAPPED', routineEntryId: 'bench-entry' });
    const extra = exercise({ exerciseId: 'dips' });

    const request = routineWithSaved(
      routine,
      [
        { exercise: extra, sets: 2, restSeconds: 90, ladder: null },
        { exercise: swap, sets: 4, restSeconds: 150, ladder: { unit: 'reps', rungs: [6, 8] } },
      ],
      [],
    );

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

  // Task 132, AC-19: left out, which the API takes as "keep what is stored".
  it('leaves out whether the routine is sent to Strava', () => {
    const request = routineWithSaved(
      { ...routine, sendToStrava: false },
      [{ exercise: exercise({ exerciseId: 'dips' }), sets: 3, restSeconds: 90, ladder: null }],
      [],
    );

    expect(request).not.toHaveProperty('sendToStrava');
  });

  it('saves a weight + time extra with its time ladder', () => {
    const farmersWalk = exercise({
      exerciseId: 'farmers-walk',
      targetWeight: 24,
      targetReps: null,
      targetTimeSeconds: 45,
      sets: [{ id: 'set', weight: 24, reps: null, timeSeconds: 45, loggedAt: '2026-11-28T17:05:00.000Z' }],
    });

    const request = routineWithSaved(
      routine,
      [{ exercise: farmersWalk, sets: 3, restSeconds: 120, ladder: { unit: 'seconds', rungs: [30, 45, 60] } }],
      [],
    );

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

    const request = routineWithSaved(
      routine,
      [{ exercise: swap, sets: 3, restSeconds: 90, ladder: { unit: 'reps', rungs: [8] } }],
      [],
    );

    expect(request.entries.map((entry) => entry.exerciseId)).toEqual(['bench', 'plank', 'carry', 'press']);
  });
});
