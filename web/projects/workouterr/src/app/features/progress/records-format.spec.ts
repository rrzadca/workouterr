import type { ExerciseResponse, RecordResponse, TrackedMetrics } from '@workouterr/api-client';
import { valueFormatFor } from '../session/services/session-format.testing';
import { personalRecordRows } from './records-format';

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
        { exerciseId: curl.id, record: record({ weight: 12.5, reps: 10 }, '2026-11-02T23:30:00Z') },
        { exerciseId: farmersWalk.id, record: record({ weight: 32, timeSeconds: 90 }) },
      ],
      [squat, plank, curl, farmersWalk],
      (exercise) => valueFormatFor(exercise.metrics, { perSide: exercise.perSide }),
      'en',
    );

    expect(rows.map((row) => [row.exercise.name, row.valueText, row.date])).toEqual([
      ['Curl', '12.5 kg × 10/side', 'Nov 3, 2026'],
      ["Farmer's walk", '32 kg × 1:30', 'Nov 2, 2026'],
      ['Plank', '45 s', 'Nov 2, 2026'],
      ['Squat', '110 kg × 6', 'Nov 2, 2026'],
    ]);
  });

  it('leaves out a record of an exercise not in the list', () => {
    const rows = personalRecordRows(
      [{ exerciseId: '0c1d2e3f-0000-4000-8000-000000000009', record: record({ reps: 8 }) }],
      [squat],
      (exercise) => valueFormatFor(exercise.metrics),
      'en',
    );

    expect(rows).toEqual([]);
  });
});
