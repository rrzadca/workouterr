import type { ExerciseProgressResponse, ProgressPointResponse, TrackedMetrics } from '@workouterr/api-client';
import type { ValueFormat } from '../session/services/session-format';
import { barHeights, chartBars, chartView, offersVolume } from './progress-format';

const translations: Record<string, string> = {
  'session.values.weight': '{{value}} kg',
  'session.values.reps': '{{reps}} reps',
  'session.values.repsPerSide': '{{reps}}/side',
  'session.values.perSide': '{{value}}/side',
};

function formatFor(metrics: TrackedMetrics, perSide = false, language = 'en'): ValueFormat {
  return {
    metrics,
    perSide,
    language,
    translate: (key, params) => translations[key].replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(params[name])),
  };
}

function point(startedAt: string, values: Partial<ProgressPointResponse>): ProgressPointResponse {
  return {
    sessionId: `5e5e5e5e-0000-4000-8000-${startedAt.slice(8, 10).padStart(12, '0')}`,
    startedAt,
    timeZone: 'Europe/Warsaw',
    weight: null,
    reps: null,
    timeSeconds: null,
    volume: null,
    ...values,
  };
}

function progressOf(metrics: TrackedMetrics, points: ProgressPointResponse[]): ExerciseProgressResponse {
  return { exerciseId: '0c1d2e3f-0000-4000-8000-000000000001', metrics, points, records: { best: null, repMaxes: [] } };
}

describe('chartView', () => {
  it('shows the mode picked for a weight and reps exercise', () => {
    expect(chartView('WEIGHT_REPS', 'top')).toBe('top');
    expect(chartView('WEIGHT_REPS', 'volume')).toBe('volume');
  });

  it('shows the best set of a reps or a time exercise, whatever the mode', () => {
    expect(chartView('REPS', 'volume')).toBe('best');
    expect(chartView('TIME', 'top')).toBe('best');
  });

  it('shows the top set of a weight and time exercise, with no volume to switch to', () => {
    expect(chartView('WEIGHT_TIME', 'volume')).toBe('top');
    expect(offersVolume('WEIGHT_TIME')).toBe(false);
    expect(offersVolume('WEIGHT_REPS')).toBe(true);
  });
});

describe('chartBars', () => {
  const bench = progressOf('WEIGHT_REPS', [
    point('2026-11-02T17:00:00Z', { weight: 70, reps: 5, volume: 1470 }),
    point('2026-11-05T17:00:00Z', { weight: 72.5, reps: 3, volume: 1302.5 }),
  ]);

  it('charts the top set weight, written with its reps', () => {
    expect(chartBars(bench, 'top', formatFor('WEIGHT_REPS'))).toEqual([
      expect.objectContaining({ value: 70, label: 'Nov 2', date: 'Nov 2, 2026', valueText: '70 kg × 5' }),
      expect.objectContaining({ value: 72.5, label: 'Nov 5', date: 'Nov 5, 2026', valueText: '72.5 kg × 3' }),
    ]);
  });

  it('charts the volume, in the language’s number format', () => {
    expect(chartBars(bench, 'volume', formatFor('WEIGHT_REPS', false, 'pl'))).toEqual([
      expect.objectContaining({ value: 1470, label: '2 lis', valueText: '1470 kg' }),
      expect.objectContaining({ value: 1302.5, label: '5 lis', valueText: '1302,5 kg' }),
    ]);
  });

  it('dates a session on its own clock', () => {
    // 23:30 UTC on 2 November is already 3 November in Warsaw.
    const late = progressOf('REPS', [point('2026-11-02T23:30:00Z', { reps: 12 })]);

    expect(chartBars(late, 'best', formatFor('REPS'))[0].label).toBe('Nov 3');
  });

  it('charts the best set of a reps or a time exercise, per side as logged', () => {
    const pullUps = progressOf('REPS', [point('2026-11-02T17:00:00Z', { reps: 12 })]);
    const sidePlank = progressOf('TIME', [point('2026-11-02T17:00:00Z', { timeSeconds: 75 })]);

    expect(chartBars(pullUps, 'best', formatFor('REPS'))[0]).toEqual(
      expect.objectContaining({ value: 12, valueText: '12 reps' }),
    );
    expect(chartBars(sidePlank, 'best', formatFor('TIME', true))[0]).toEqual(
      expect.objectContaining({ value: 75, valueText: '1:15/side' }),
    );
  });
});

describe('chartBars of a weight and time exercise', () => {
  it('charts the top set weight, written with its time in the language’s number format', () => {
    const farmersWalk = progressOf('WEIGHT_TIME', [
      point('2026-11-02T17:00:00Z', { weight: 32, timeSeconds: 45 }),
      point('2026-11-05T17:00:00Z', { weight: 34.5, timeSeconds: 90 }),
    ]);

    expect(chartBars(farmersWalk, 'top', formatFor('WEIGHT_TIME', false, 'pl'))).toEqual([
      expect.objectContaining({ value: 32, valueText: '32 kg × 45 s' }),
      expect.objectContaining({ value: 34.5, valueText: '34,5 kg × 1:30' }),
    ]);
  });
});

describe('barHeights', () => {
  it('measures each bar against the tallest', () => {
    const bars = [40, 80, 0].map((value) => ({ sessionId: '', value, label: '', date: '', valueText: '' }));

    expect(barHeights(bars)).toEqual([50, 100, 0]);
  });

  it('keeps every bar flat when every value is 0', () => {
    expect(barHeights([{ sessionId: '', value: 0, label: '', date: '', valueText: '' }])).toEqual([0]);
  });
});
