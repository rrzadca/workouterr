import { SaveSessionBody, type SessionStartResponse } from '@workouterr/api-client';
import {
  changeSet,
  changeTarget,
  hasValues,
  logSet,
  loggedSetCount,
  nextSet,
  setCount,
  startSession,
  toSessionRequest,
  unlogSet,
} from './session-changes';

const pushDay: SessionStartResponse = {
  routineId: '7a1c2b3d-0000-4000-8000-000000000001',
  routineName: 'Push day',
  entries: [
    {
      routineEntryId: '7a1c2b3d-0000-4000-8000-0000000000e1',
      exerciseId: '1d0c7a52-0b8e-4a55-9b3e-5b1f8f0a1a01',
      exerciseName: 'Bench press',
      metrics: 'WEIGHT_REPS',
      sets: 3,
      restSeconds: 120,
      targetWeight: 40,
      targetReps: 10,
      targetTimeSeconds: null,
      previous: null,
    },
    {
      routineEntryId: '7a1c2b3d-0000-4000-8000-0000000000e2',
      exerciseId: '1d0c7a52-0b8e-4a55-9b3e-5b1f8f0a1a02',
      exerciseName: 'Plank',
      metrics: 'TIME',
      sets: 2,
      restSeconds: 60,
      targetWeight: null,
      targetReps: null,
      targetTimeSeconds: null,
      previous: null,
    },
  ],
};

// IDs in the order they are made: session, then each exercise followed by its sets.
function counter() {
  let next = 0;
  return () => `00000000-0000-4000-8000-${String(++next).padStart(12, '0')}`;
}

function started() {
  return startSession(pushDay, '2026-11-28T17:00:00.000Z', 'Europe/Warsaw', counter());
}

describe('startSession', () => {
  it('makes an unsaved session with one exercise per entry, in order', () => {
    const session = started();

    expect(session.version).toBe(0);
    expect(session.routineId).toBe(pushDay.routineId);
    expect(session.exercises.map((exercise) => [exercise.kind, exercise.routineEntryId])).toEqual([
      ['ROUTINE', pushDay.entries[0].routineEntryId],
      ['ROUTINE', pushDay.entries[1].routineEntryId],
    ]);
  });

  it('prefills every set of an entry with its target, none logged', () => {
    const [bench] = started().exercises;

    expect(bench.sets).toHaveLength(3);
    for (const set of bench.sets) {
      expect(set).toMatchObject({ weight: 40, reps: 10, timeSeconds: null, loggedAt: null });
    }
  });

  it('leaves an entry without history with no target and empty sets, for the user to enter once', () => {
    const plank = started().exercises[1];

    expect(plank).toMatchObject({ targetWeight: null, targetReps: null, targetTimeSeconds: null });
    expect(plank.sets.map((set) => set.timeSeconds)).toEqual([null, null]);
    expect(plank.sets.some((set) => hasValues(set, 'TIME'))).toBe(false);
  });

  it('gives the session, its exercises and its sets their own IDs', () => {
    const session = started();
    const ids = [
      session.id,
      ...session.exercises.flatMap((exercise) => [exercise.id, ...exercise.sets.map((set) => set.id)]),
    ];

    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('changes', () => {
  it('changes the target and the sets not yet logged, never a logged one', () => {
    let session = started();
    const bench = session.exercises[0];
    session = logSet(session, bench.id, bench.sets[0].id, '2026-11-28T17:05:00.000Z');

    session = changeTarget(session, bench.id, { weight: 42.5, reps: 8, timeSeconds: null });

    const changed = session.exercises[0];
    expect(changed).toMatchObject({ targetWeight: 42.5, targetReps: 8 });
    expect(changed.sets.map((set) => [set.weight, set.reps])).toEqual([
      [40, 10],
      [42.5, 8],
      [42.5, 8],
    ]);
  });

  it('changes one set only, leaving the target', () => {
    let session = started();
    const bench = session.exercises[0];

    session = changeSet(session, bench.id, bench.sets[1].id, { weight: 40, reps: 9, timeSeconds: null });

    expect(session.exercises[0].targetReps).toBe(10);
    expect(session.exercises[0].sets.map((set) => set.reps)).toEqual([10, 9, 10]);
  });

  it('logs and unlogs a set, keeping its values', () => {
    let session = started();
    const bench = session.exercises[0];

    session = logSet(session, bench.id, bench.sets[0].id, '2026-11-28T17:05:00.000Z');
    expect(session.exercises[0].sets[0]).toMatchObject({ reps: 10, loggedAt: '2026-11-28T17:05:00.000Z' });

    session = unlogSet(session, bench.id, bench.sets[0].id);
    expect(session.exercises[0].sets[0]).toMatchObject({ reps: 10, loggedAt: null });
  });

  it('leaves the session it was given unchanged', () => {
    const session = started();
    const bench = session.exercises[0];

    logSet(session, bench.id, bench.sets[0].id, '2026-11-28T17:05:00.000Z');

    expect(session.exercises[0].sets[0].loggedAt).toBeNull();
  });
});

describe('nextSet and counts', () => {
  it('points at the first set not logged, across exercises, and counts logged sets', () => {
    let session = started();
    const [bench, plank] = session.exercises;
    expect(nextSet(session)).toEqual({ exerciseId: bench.id, setId: bench.sets[0].id });

    for (const set of bench.sets) {
      session = logSet(session, bench.id, set.id, '2026-11-28T17:05:00.000Z');
    }

    expect(nextSet(session)).toEqual({ exerciseId: plank.id, setId: plank.sets[0].id });
    expect(loggedSetCount(session.exercises)).toBe(3);
    expect(setCount(session.exercises)).toBe(5);
  });

  it('is null once every set is logged', () => {
    let session = started();
    for (const exercise of session.exercises) {
      for (const set of exercise.sets) {
        session = logSet(session, exercise.id, set.id, '2026-11-28T17:05:00.000Z');
      }
    }

    expect(nextSet(session)).toBeNull();
  });
});

describe('toSessionRequest', () => {
  it("is a save the contract allows, based on the session's version", () => {
    const session = { ...started(), version: 3 };

    const request = toSessionRequest(session);

    expect(SaveSessionBody.safeParse(request).success).toBe(true);
    expect(request.version).toBe(3);
    expect(request.exercises[0].sets).toHaveLength(3);
  });
});

describe('hasValues', () => {
  it('needs a value in every tracked metric, and only those', () => {
    expect(hasValues({ weight: 40, reps: 10, timeSeconds: null }, 'WEIGHT_REPS')).toBe(true);
    expect(hasValues({ weight: 0, reps: 10, timeSeconds: null }, 'WEIGHT_REPS')).toBe(true);
    expect(hasValues({ weight: 40, reps: null, timeSeconds: null }, 'WEIGHT_REPS')).toBe(false);
    expect(hasValues({ weight: null, reps: 12, timeSeconds: null }, 'REPS')).toBe(true);
    expect(hasValues({ weight: null, reps: null, timeSeconds: 0 }, 'TIME')).toBe(true);
    expect(hasValues({ weight: null, reps: 10, timeSeconds: null }, 'TIME')).toBe(false);
  });
});
