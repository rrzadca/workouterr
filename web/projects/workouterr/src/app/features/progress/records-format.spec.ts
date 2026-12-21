import type { ExerciseResponse, RecordResponse, TrackedMetrics } from '@workouterr/api-client';
import type { ValueFormat } from '../session/services/session-format';
import { exerciseRecords, personalRecordRows } from './records-format';

const translations: Record<string, string> = {
  'session.values.weight': '{{value}} kg',
  'session.values.reps': '{{reps}} reps',
  'session.values.repsPerSide': '{{reps}}/side',
  'session.values.perSide': '{{value}}/side',
};

function formatFor(metrics: TrackedMetrics, perSide = false): ValueFormat {
  return {
    metrics,
    perSide,
    language: 'en',
    translate: (key, params) => translations[key].replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(params[name])),
  };
}

// A record of a session in Warsaw; 2 November 2026 at 23:30 UTC is already the 3rd there.
function record(values: Partial<RecordResponse>, startedAt = '2026-11-02T17:00:00Z'): RecordResponse {
  return {
    sessionId: '5e5e5e5e-0000-4000-8000-000000000001',
    startedAt,
    timeZone: 'Europe/Warsaw',
    weight: null,
    reps: null,
    timeSeconds: null,
    ...values,
  };
}

function exercise(id: string, name: string, metrics: TrackedMetrics, perSide = false): ExerciseResponse {
  return {
    id,
    name,
    description: null,
    metrics,
    weightStep: null,
    timeStepSeconds: null,
    perSide,
    muscleGroups: ['LEGS'],
    isArchived: false,
    isUsed: true,
  };
}

describe('exerciseRecords', () => {
  it('writes the heaviest set and a rep-max row per rep count', () => {
    const heaviest = record({ weight: 82.5, reps: 5 }, '2026-11-02T23:30:00Z');

    const records = exerciseRecords(
      { best: heaviest, repMaxes: [heaviest, record({ weight: 70, reps: 10 })] },
      formatFor('WEIGHT_REPS'),
    );

    expect(records).toEqual({
      best: { valueText: '82.5 kg × 5', date: 'Nov 3, 2026' },
      repMaxes: [
        { reps: 5, weightText: '82.5 kg', date: 'Nov 3, 2026' },
        { reps: 10, weightText: '70 kg', date: 'Nov 2, 2026' },
      ],
    });
  });

  it('writes a per-side exercise’s weights per side', () => {
    const best = record({ weight: 20, reps: 10 });

    const records = exerciseRecords({ best, repMaxes: [best] }, formatFor('WEIGHT_REPS', true));

    expect(records.best?.valueText).toBe('20 kg × 10/side');
    expect(records.repMaxes[0].weightText).toBe('20 kg/side');
  });

  it('writes the most reps and the longest set, with no rep-max rows', () => {
    expect(exerciseRecords({ best: record({ reps: 12 }), repMaxes: [] }, formatFor('REPS'))).toEqual({
      best: { valueText: '12 reps', date: 'Nov 2, 2026' },
      repMaxes: [],
    });
    expect(
      exerciseRecords({ best: record({ timeSeconds: 90 }), repMaxes: [] }, formatFor('TIME')).best?.valueText,
    ).toBe('1:30');
  });

  it('writes the heaviest weight and time set with its time, with no rep-max rows', () => {
    expect(
      exerciseRecords({ best: record({ weight: 32, timeSeconds: 45 }), repMaxes: [] }, formatFor('WEIGHT_TIME')),
    ).toEqual({ best: { valueText: '32 kg × 45 s', date: 'Nov 2, 2026' }, repMaxes: [] });
  });

  it('has no best record until a set counts', () => {
    expect(exerciseRecords({ best: null, repMaxes: [] }, formatFor('WEIGHT_REPS')).best).toBeNull();
  });
});

describe('personalRecordRows', () => {
  const squat = exercise('0c1d2e3f-0000-4000-8000-000000000001', 'Squat', 'WEIGHT_REPS');
  const plank = exercise('0c1d2e3f-0000-4000-8000-000000000002', 'Plank', 'TIME');
  const curl = exercise('0c1d2e3f-0000-4000-8000-000000000003', 'Curl', 'WEIGHT_REPS', true);
  const farmersWalk = exercise('0c1d2e3f-0000-4000-8000-000000000004', "Farmer's walk", 'WEIGHT_TIME');

  it('writes each exercise’s best record in its own format, by name', () => {
    const rows = personalRecordRows(
      [
        { exerciseId: squat.id, record: record({ weight: 110, reps: 6 }) },
        { exerciseId: plank.id, record: record({ timeSeconds: 45 }) },
        { exerciseId: curl.id, record: record({ weight: 12.5, reps: 10 }) },
        { exerciseId: farmersWalk.id, record: record({ weight: 32, timeSeconds: 90 }) },
      ],
      [squat, plank, curl, farmersWalk],
      (exercise) => formatFor(exercise.metrics, exercise.perSide),
      'en',
    );

    expect(rows.map((row) => [row.exercise.name, row.valueText, row.date])).toEqual([
      ['Curl', '12.5 kg × 10/side', 'Nov 2, 2026'],
      ["Farmer's walk", '32 kg × 1:30', 'Nov 2, 2026'],
      ['Plank', '45 s', 'Nov 2, 2026'],
      ['Squat', '110 kg × 6', 'Nov 2, 2026'],
    ]);
  });

  it('leaves out a record of an exercise not in the list', () => {
    const rows = personalRecordRows(
      [{ exerciseId: '0c1d2e3f-0000-4000-8000-000000000009', record: record({ reps: 8 }) }],
      [squat],
      (exercise) => formatFor(exercise.metrics),
      'en',
    );

    expect(rows).toEqual([]);
  });
});
