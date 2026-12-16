import type { ExerciseResponse, SessionExerciseResponse, SessionSummaryResponse } from '@workouterr/api-client';
import { byMonth, dayTile, durationOf, exerciseView, meetsTarget } from './history-format';

function summary(id: string, startedAt: string, timeZone = 'Europe/Warsaw'): SessionSummaryResponse {
  return {
    id,
    version: 1,
    startedAt,
    timeZone,
    finishedAt: startedAt,
    routineName: 'Legs',
    planName: null,
    loggedSets: 0,
    weightLifted: 0,
  };
}

const squat: ExerciseResponse = {
  id: '0c1d2e3f-0000-4000-8000-000000000001',
  name: 'Squat',
  description: null,
  metrics: 'WEIGHT_REPS',
  weightStep: 2.5,
  timeStepSeconds: null,
  perSide: false,
  muscleGroups: ['LEGS'],
  isArchived: false,
};

function squatInSession(change: Partial<SessionExerciseResponse> = {}): SessionExerciseResponse {
  return {
    id: '1c1d2e3f-0000-4000-8000-000000000001',
    exerciseId: squat.id,
    exerciseName: 'Squat',
    kind: 'ROUTINE',
    routineEntryId: '2c1d2e3f-0000-4000-8000-000000000001',
    targetWeight: 40,
    targetReps: 10,
    targetTimeSeconds: null,
    mark: 'INCREASE',
    note: 'Deep.',
    sets: [
      {
        id: '3c1d2e3f-0000-4000-8000-000000000001',
        weight: 40,
        reps: 10,
        timeSeconds: null,
        loggedAt: '2026-11-28T17:10:00Z',
      },
      {
        id: '3c1d2e3f-0000-4000-8000-000000000002',
        weight: 40,
        reps: 8,
        timeSeconds: null,
        loggedAt: '2026-11-28T17:14:00Z',
      },
      { id: '3c1d2e3f-0000-4000-8000-000000000003', weight: 40, reps: 10, timeSeconds: null, loggedAt: null },
    ],
    ...change,
  };
}

const format = {
  language: 'en',
  translate: (key: string, params: Record<string, unknown>) =>
    key === 'session.values.weight' ? `${String(params['value'])} kg` : key,
};

describe('history format', () => {
  it('groups the sessions by the month they were done in, on their own clock', () => {
    const sessions = [
      // 1 December in Warsaw, still 30 November in UTC.
      summary('a', '2026-11-30T23:30:00Z'),
      summary('b', '2026-11-28T17:00:00Z'),
      // 31 October in New York, 1 November in UTC.
      summary('c', '2026-11-01T02:00:00Z', 'America/New_York'),
    ];

    expect(byMonth(sessions, 'en').map((month) => [month.label, month.sessions.map((session) => session.id)])).toEqual([
      ['December 2026', ['a']],
      ['November 2026', ['b']],
      ['October 2026', ['c']],
    ]);
    expect(byMonth(sessions, 'pl')[0].label).toBe('grudzień 2026');
  });

  it("writes the day tile in the session's time zone", () => {
    expect(dayTile('2026-11-30T23:30:00Z', 'Europe/Warsaw', 'en')).toEqual({ day: '1', weekday: 'Tue' });
    expect(dayTile('2026-11-30T23:30:00Z', 'Europe/Warsaw', 'pl')).toEqual({ day: '1', weekday: 'wt.' });
  });

  it('splits the duration into hours and whole minutes', () => {
    expect(durationOf('2026-11-28T17:00:00Z', '2026-11-28T18:12:20Z')).toEqual({ hours: 1, minutes: 12 });
    expect(durationOf('2026-11-28T17:00:00Z', '2026-11-28T17:45:40Z')).toEqual({ hours: 0, minutes: 46 });
  });

  it('shows the logged sets only, each against the target, with the mark and the note', () => {
    expect(exerciseView(squatInSession(), squat, format)).toEqual({
      id: '1c1d2e3f-0000-4000-8000-000000000001',
      name: 'Squat',
      kind: 'ROUTINE',
      skipped: false,
      mark: 'INCREASE',
      target: '3 × 10 @ 40 kg',
      sets: [
        { id: '3c1d2e3f-0000-4000-8000-000000000001', text: '40 kg × 10', metTarget: true },
        { id: '3c1d2e3f-0000-4000-8000-000000000002', text: '40 kg × 8', metTarget: false },
      ],
      note: 'Deep.',
    });
  });

  it('marks an exercise without a logged set as skipped, without its mark', () => {
    const skipped = squatInSession({ sets: [] });

    expect(exerciseView(skipped, squat, format)).toMatchObject({ skipped: true, mark: null, sets: [] });
  });

  it('gives a swapped or extra exercise no mark, and a routine one without a stored mark keep', () => {
    expect(exerciseView(squatInSession({ kind: 'EXTRA', mark: null }), squat, format).mark).toBeNull();
    expect(exerciseView(squatInSession({ mark: null }), squat, format).mark).toBe('KEEP');
  });

  it('meets the target on every tracked metric, or not at all', () => {
    const target = { weight: 40, reps: 10, timeSeconds: null };
    expect(meetsTarget({ weight: 42.5, reps: 10, timeSeconds: null }, target, 'WEIGHT_REPS')).toBe(true);
    expect(meetsTarget({ weight: 42.5, reps: 9, timeSeconds: null }, target, 'WEIGHT_REPS')).toBe(false);
    expect(meetsTarget({ weight: null, reps: 12, timeSeconds: null }, { ...target, weight: null }, 'REPS')).toBe(true);
    expect(meetsTarget({ weight: null, reps: null, timeSeconds: 40 }, { ...target, timeSeconds: 45 }, 'TIME')).toBe(
      false,
    );
  });
});
