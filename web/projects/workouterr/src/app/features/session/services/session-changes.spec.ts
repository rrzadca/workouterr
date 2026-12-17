import { SaveSessionBody, type SessionStartResponse } from '@workouterr/api-client';
import {
  addExtraExercise,
  addSet,
  asNewSession,
  lastLoggedAt,
  canRemoveSet,
  canSkip,
  canSwap,
  changeMark,
  changeNote,
  chosenMarksOf,
  isSkipped,
  preSelectMarks,
  removeExercise,
  removeSet,
  restoreExercise,
  skipExercise,
  swapExercise,
  undoSwap,
  changeSet,
  changeSetOrTarget,
  changeTarget,
  hasValues,
  logSet,
  loggedSetCount,
  nextSet,
  setCount,
  startSession,
  targetSetId,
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
  return startSession(pushDay, '2026-11-28T17:00:00.000Z', 'Europe/Warsaw', { newId: counter() });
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

  it('leaves an entry without history with no target and empty sets, for the first set to fill in', () => {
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

describe('the first set without history', () => {
  const [benchEntry, plankEntry] = pushDay.entries;

  it('is the target set until a set of the exercise is logged, and again once none is', () => {
    let session = started();
    const plank = session.exercises[1];
    expect(targetSetId(plank, plankEntry)).toBe(plank.sets[0].id);

    session = logSet(session, plank.id, plank.sets[1].id, '2026-11-28T17:05:00.000Z');
    expect(targetSetId(session.exercises[1], plankEntry)).toBeNull();

    session = unlogSet(session, plank.id, plank.sets[1].id);
    expect(targetSetId(session.exercises[1], plankEntry)).toBe(plank.sets[0].id);
  });

  it('is never the target set when the exercise started from a target, previous numbers or not', () => {
    const bench = started().exercises[0];

    expect(benchEntry.previous).toBeNull();
    expect(targetSetId(bench, benchEntry)).toBeNull();
  });

  it("judges by the exercise's own target when the start data is gone", () => {
    const [bench, plank] = started().exercises;

    expect(targetSetId(plank, undefined)).toBe(plank.sets[0].id);
    expect(targetSetId(bench, undefined)).toBeNull();
  });

  it('changes the target and every set not logged, copying no ID or log time', () => {
    let session = started();
    const plank = session.exercises[1];

    session = changeSetOrTarget(session, plank.id, plank.sets[0].id, { ...plank.sets[0], timeSeconds: 30 }, plankEntry);

    const changed = session.exercises[1];
    expect(changed.targetTimeSeconds).toBe(30);
    expect(changed.sets.map((set) => [set.id, set.timeSeconds, set.loggedAt])).toEqual([
      [plank.sets[0].id, 30, null],
      [plank.sets[1].id, 30, null],
    ]);
  });

  it('changes only the set itself otherwise', () => {
    let session = started();
    const [bench, plank] = session.exercises;

    session = changeSetOrTarget(session, plank.id, plank.sets[1].id, { ...plank.sets[1], timeSeconds: 30 }, plankEntry);
    session = changeSetOrTarget(session, bench.id, bench.sets[0].id, { ...bench.sets[0], reps: 8 }, benchEntry);

    expect(session.exercises[1].targetTimeSeconds).toBeNull();
    expect(session.exercises[1].sets.map((set) => set.timeSeconds)).toEqual([null, 30]);
    expect(session.exercises[0].targetReps).toBe(10);
    expect(session.exercises[0].sets.map((set) => set.reps)).toEqual([8, 10, 10]);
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

const bench = (session: ReturnType<typeof started>) => session.exercises[0];
const entries = new Map(pushDay.entries.map((entry) => [entry.routineEntryId, entry]));
const loggedAt = '2026-11-28T17:05:00.000Z';
const pullUps = { exerciseId: '1d0c7a52-0b8e-4a55-9b3e-5b1f8f0a1a09', exerciseName: 'Pull-up' };

function logAll(session: ReturnType<typeof started>, exerciseId: string) {
  const exercise = session.exercises.find((candidate) => candidate.id === exerciseId)!;
  return exercise.sets.reduce((logged, set) => logSet(logged, exerciseId, set.id, loggedAt), session);
}

describe('adding and removing sets', () => {
  it('adds a set from the target, for today only', () => {
    const session = changeTarget(started(), bench(started()).id, { weight: 42.5, reps: 8, timeSeconds: null });

    const added = addSet(session, bench(session).id, () => 'added-set');

    expect(
      bench(added)
        .sets.map((set) => set.id)
        .at(-1),
    ).toBe('added-set');
    expect(bench(added).sets.at(-1)).toMatchObject({ weight: 42.5, reps: 8, loggedAt: null });
  });

  it('removes the last set not logged, and keeps one', () => {
    let session = started();
    const [first, second, third] = bench(session).sets;
    session = logSet(session, bench(session).id, third.id, loggedAt);

    session = removeSet(session, bench(session).id);
    expect(bench(session).sets.map((set) => set.id)).toEqual([first.id, third.id]);

    // Only the logged set and one other are left: the other goes, never the logged one.
    session = removeSet(session, bench(session).id);
    expect(bench(session).sets.map((set) => set.id)).toEqual([third.id]);
    expect(canRemoveSet(bench(session))).toBe(false);
    expect(second).toBeDefined();
  });
});

describe('skipping', () => {
  it('drops the sets, so nothing was done, and restores the routine count from the target', () => {
    const session = skipExercise(started(), bench(started()).id);

    expect(isSkipped(bench(session))).toBe(true);
    expect(nextSet(session)?.exerciseId).toBe(session.exercises[1].id);

    const restored = restoreExercise(session, bench(session).id, 3, counter());
    expect(bench(restored).sets).toHaveLength(3);
    expect(bench(restored).sets[0]).toMatchObject({ weight: 40, reps: 10, loggedAt: null });
  });

  it('is refused once a set is logged', () => {
    const session = logSet(started(), bench(started()).id, bench(started()).sets[0].id, loggedAt);

    expect(canSkip(bench(session))).toBe(false);
    expect(skipExercise(session, bench(session).id)).toEqual(session);
  });
});

describe('swapping', () => {
  it("puts another exercise in the entry's place, with its prefill, as many sets and a new row", () => {
    const session = swapExercise(
      started(),
      bench(started()).id,
      { ...pullUps, target: { weight: null, reps: 8, timeSeconds: null } },
      () => 'swap',
    );

    expect(bench(session)).toMatchObject({
      id: 'swap',
      exerciseId: pullUps.exerciseId,
      kind: 'SWAPPED',
      routineEntryId: pushDay.entries[0].routineEntryId,
      targetReps: 8,
      mark: null,
    });
    expect(bench(session).sets.map((set) => set.reps)).toEqual([8, 8, 8]);
  });

  it("is undone back to the entry's own exercise as the session started it", () => {
    const swapped = swapExercise(started(), bench(started()).id, {
      ...pullUps,
      target: { weight: null, reps: null, timeSeconds: null },
    });

    const undone = undoSwap(swapped, bench(swapped).id, pushDay.entries[0], counter());

    expect(bench(undone)).toMatchObject({
      kind: 'ROUTINE',
      exerciseId: pushDay.entries[0].exerciseId,
      targetWeight: 40,
    });
    expect(bench(undone).sets).toHaveLength(3);
  });

  it('is refused once a set is logged', () => {
    const session = logSet(started(), bench(started()).id, bench(started()).sets[0].id, loggedAt);

    expect(canSwap(bench(session))).toBe(false);
  });
});

describe('extra exercises', () => {
  it('are added at the end without an entry or a mark, and removed while nothing is logged', () => {
    const session = addExtraExercise(
      started(),
      { ...pullUps, target: { weight: null, reps: 10, timeSeconds: null } },
      3,
      () => 'extra',
    );

    expect(session.exercises.at(-1)).toMatchObject({ id: 'extra', kind: 'EXTRA', routineEntryId: null, mark: null });
    expect(removeExercise(session, 'extra').exercises).toHaveLength(2);

    const logged = logSet(session, 'extra', session.exercises[2].sets[0].id, loggedAt);
    expect(removeExercise(logged, 'extra').exercises).toHaveLength(3);
  });
});

describe('notes', () => {
  it('keep what is typed and are sent trimmed, none when blank', () => {
    let session = changeNote(started(), bench(started()).id, '  Felt light ');
    expect(bench(session).note).toBe('  Felt light ');
    expect(toSessionRequest(session).exercises[0].note).toBe('Felt light');

    session = changeNote(session, bench(session).id, '   ');
    expect(toSessionRequest(session).exercises[0].note).toBeNull();
  });
});

describe('marks', () => {
  it("pre-select increase once each of the routine's sets met the target, else keep", () => {
    let session = preSelectMarks(started(), entries, new Set());
    expect(bench(session).mark).toBe('KEEP');

    session = preSelectMarks(logAll(session, bench(session).id), entries, new Set());
    expect(bench(session).mark).toBe('INCREASE');

    // One set below the target.
    const [first] = bench(session).sets;
    session = preSelectMarks(
      changeSet(session, bench(session).id, first.id, { weight: 40, reps: 9, timeSeconds: null }),
      entries,
      new Set(),
    );
    expect(bench(session).mark).toBe('KEEP');
  });

  it("leave a chosen mark alone, and only a routine entry's exercise has one", () => {
    const logged = logAll(started(), bench(started()).id);
    const chosen = changeMark(logged, bench(logged).id, 'DECREASE');

    expect(bench(preSelectMarks(chosen, entries, new Set([bench(chosen).id]))).mark).toBe('DECREASE');

    const extra = addExtraExercise(
      chosen,
      { ...pullUps, target: { weight: null, reps: 5, timeSeconds: null } },
      1,
      () => 'extra',
    );
    expect(changeMark(extra, 'extra', 'INCREASE').exercises[2].mark).toBeNull();
  });

  it('count as chosen after a reload when they differ from pre-select', () => {
    const logged = preSelectMarks(logAll(started(), bench(started()).id), entries, new Set());
    expect(chosenMarksOf(logged, entries).size).toBe(0);

    const chosen = changeMark(logged, bench(logged).id, 'KEEP');
    expect([...chosenMarksOf(chosen, entries)]).toEqual([bench(chosen).id]);
  });
});

describe('sync helpers', () => {
  it('copy a session under new IDs, never saved, keeping everything else', () => {
    const session = {
      ...logSet(started(), started().exercises[0].id, started().exercises[0].sets[0].id, 'x'),
      version: 4,
    };
    const ids = counter();
    // Past the IDs `started` used.
    Array.from({ length: 20 }, ids);

    const copy = asNewSession(session, ids);

    expect(copy.version).toBe(0);
    const oldIds = new Set([
      session.id,
      ...session.exercises.flatMap((exercise) => [exercise.id, ...exercise.sets.map((set) => set.id)]),
    ]);
    const newIds = [
      copy.id,
      ...copy.exercises.flatMap((exercise) => [exercise.id, ...exercise.sets.map((set) => set.id)]),
    ];
    expect(newIds.some((id) => oldIds.has(id))).toBe(false);
    expect(new Set(newIds).size).toBe(newIds.length);
    // Everything but the IDs, which the copy replaces.
    const withoutIds = (copied: typeof session) =>
      copied.exercises.map((exercise) => ({
        ...exercise,
        id: null,
        sets: exercise.sets.map((set) => ({ ...set, id: null })),
      }));
    expect(withoutIds(copy)).toEqual(withoutIds(session));
    expect(copy.startedAt).toBe(session.startedAt);
  });

  it('find the last logged set, or none', () => {
    const session = started();
    expect(lastLoggedAt(session)).toBeNull();

    const bench = session.exercises[0];
    const logged = logSet(
      logSet(session, bench.id, bench.sets[1].id, '2026-11-28T17:20:00.000Z'),
      bench.id,
      bench.sets[0].id,
      '2026-11-28T17:10:00.000Z',
    );
    expect(lastLoggedAt(logged)).toBe('2026-11-28T17:20:00.000Z');
  });
});
