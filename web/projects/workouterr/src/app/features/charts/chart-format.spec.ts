import type { BodyChartPointResponse } from '@workouterr/api-client';
import {
  boxLeft,
  chartDates,
  dateAxis,
  distanceAxis,
  formatAxisDate,
  formatAxisDistance,
  formatChange,
  formatVolume,
  formatWeightLifted,
  ftpAxis,
  ftpScale,
  loadAxis,
  loadScale,
  measuresScale,
  nearestDate,
  pointsAt,
  volumeAxis,
  volumeScale,
  weightLiftedScale,
  weightScale,
} from './chart-format';
import type { ChartPoints } from './chart-line';

type LineName = 'weight' | 'chest' | 'arm' | 'waist' | 'leg';
const empty: ChartPoints<LineName, BodyChartPointResponse> = {
  weight: [],
  chest: [],
  arm: [],
  waist: [],
  leg: [],
};
const point = (date: string, value: number, changePercent: number) => ({ date, value, changePercent });
const chart: ChartPoints<LineName, BodyChartPointResponse> = {
  ...empty,
  weight: [point('2026-12-05', 83, 0), point('2026-12-12', 82.4, -0.7), point('2026-12-19', 81.6, -1.7)],
  waist: [point('2026-12-05', 88, 0), point('2026-12-15', 86.5, -1.7)],
  leg: [point('2026-12-15', 58, 0)],
};
const day = (date: string) => Date.parse(date);

describe('chartDates', () => {
  it('lists every date with a point once, oldest first', () => {
    expect(chartDates(chart)).toEqual(['2026-12-05', '2026-12-12', '2026-12-15', '2026-12-19']);
    expect(chartDates(empty)).toEqual([]);
  });
});

// Task 72, AC-16
describe('nearestDate', () => {
  const dates = chartDates(chart);

  it.each([
    { tapped: '2026-12-13', nearest: '2026-12-12' },
    { tapped: '2026-12-14', nearest: '2026-12-15' },
    { tapped: '2026-12-19', nearest: '2026-12-19' },
    { tapped: '2026-11-01', nearest: '2026-12-05' },
    { tapped: '2027-02-01', nearest: '2026-12-19' },
  ])('takes a tap at $tapped to $nearest', ({ tapped, nearest }) => {
    expect(nearestDate(dates, day(tapped))).toBe(nearest);
  });

  it('has none without points', () => {
    expect(nearestDate([], day('2026-12-13'))).toBeNull();
  });
});

// AC-16
describe('pointsAt', () => {
  it("gives each line's last point up to the date, and none for a line that hasn't started", () => {
    expect(pointsAt(chart, '2026-12-12')).toEqual([
      { id: 'weight', point: chart.weight[1] },
      { id: 'chest', point: null },
      { id: 'arm', point: null },
      { id: 'waist', point: chart.waist[0] },
      { id: 'leg', point: null },
    ]);
  });
});

// Task 73, AC-16
describe('boxLeft', () => {
  it.each([
    { where: 'right of a line in the left half', lineX: 100, chartWidth: 800, left: 112 },
    { where: 'left of a line in the right half', lineX: 700, chartWidth: 800, left: 488 },
    { where: 'beside the line at the left end', lineX: 40, chartWidth: 800, left: 52 },
    { where: 'beside the line at the right end', lineX: 790, chartWidth: 800, left: 578 },
    // A phone: too narrow for the box beside a line in the middle, so it covers the line instead of leaving.
    { where: 'against the right edge', lineX: 140, chartWidth: 300, left: 100 },
    { where: 'against the left edge', lineX: 160, chartWidth: 300, left: 0 },
    { where: 'at the left edge when it is as wide as the chart', lineX: 10, chartWidth: 180, left: 0 },
  ])('puts a box $where', ({ lineX, chartWidth, left }) => {
    expect(boxLeft(lineX, 200, chartWidth)).toBe(left);
  });
});

// Task 107, AC-2 and AC-19. The ends are exact, as the FTP's.
describe('the axes of the weight and the measures', () => {
  const pointsOf = (values: readonly number[]) => values.map((value) => point('2026-12-05', value, 0));

  it.each([
    { averages: [82, 82.2], axis: { min: 80, max: 85, interval: 1 } },
    { averages: [82], axis: { min: 80, max: 84, interval: 1 } },
    { averages: [78, 102.5], axis: { min: 75, max: 105, interval: 5 } },
    // Exactly the least shown, which is not widened.
    { averages: [80, 84], axis: { min: 80, max: 84, interval: 1 } },
    // Widened by 0.3 each way, onto whole kilograms exactly.
    { averages: [80.3, 83.7], axis: { min: 80, max: 84, interval: 1 } },
  ])('covers at least 4 kg, on whole steps, around $averages', ({ averages, axis }) => {
    expect(weightScale.axis({ weight: pointsOf(averages) })).toEqual(axis);
  });

  it.each([
    { measures: { arm: [38], chest: [103.5] }, axis: { min: 20, max: 120, interval: 20 } },
    { measures: { waist: [86] }, axis: { min: 84, max: 88, interval: 1 } },
    { measures: { waist: [88, 86.5], leg: [] }, axis: { min: 85, max: 90, interval: 1 } },
  ])('covers at least 4 cm, on whole steps, around $measures', ({ measures, axis }) => {
    const chart = Object.fromEntries(Object.entries(measures).map(([name, values]) => [name, pointsOf(values)]));
    expect(measuresScale.axis(chart)).toEqual(axis);
  });

  // Task 107, AC-1 and AC-6
  it.each([
    { unit: 'kg', scale: weightScale },
    { unit: 'cm', scale: measuresScale },
  ])('draw the $unit, with whole labels, and keep the change as a text', ({ unit, scale }) => {
    const first = point('2026-12-12', 82.4, -0.7);

    expect(scale.height(first)).toBe(82.4);
    expect(scale.formatChange?.(first, 'pl')).toBe('-0,7%');
    for (const language of ['en', 'pl']) {
      expect(scale.formatAxisLabel(105, language).replaceAll('\u00a0', ' ')).toBe(`105 ${unit}`);
    }
  });
});

// Task 75, AC-15
describe('distanceAxis', () => {
  it.each([
    { longest: 0, axis: { min: 0, max: 1, interval: 1 } },
    { longest: 0.1, axis: { min: 0, max: 1, interval: 1 } },
    // A whole step itself: the axis ends on the next, so the point isn't at the edge.
    { longest: 50, axis: { min: 0, max: 60, interval: 10 } },
    { longest: 64, axis: { min: 0, max: 80, interval: 20 } },
    { longest: 1240, axis: { min: 0, max: 1500, interval: 500 } },
  ])('goes from 0 to a whole step above $longest km', ({ longest, axis }) => {
    const chart = {
      Ride: [{ date: '2026-12-07', kilometers: 0 }],
      Walk: [{ date: '2026-12-07', kilometers: longest }],
    };
    expect(distanceAxis(chart)).toEqual(axis);
  });

  it('has its labels in km', () => {
    expect([0, 1500].map((kilometers) => formatAxisDistance(kilometers, 'en'))).toEqual(['0 km', '1500 km']);
    expect(formatAxisDistance(1500, 'pl')).toBe('1500 km');
  });
});

// Task 103, AC-7
describe('volumeAxis', () => {
  const volumePoint = (volume: number, changePercent = 0) => ({ date: '2026-12-07', volume, changePercent });

  it.each([
    { highest: 0.25, axis: { min: 0, max: 1, interval: 1 } },
    { highest: 787.5, axis: { min: 0, max: 800, interval: 200 } },
    // A whole step itself: the axis ends on the next, so the point isn't at the edge.
    { highest: 1500, axis: { min: 0, max: 2000, interval: 500 } },
    { highest: 12_358.5, axis: { min: 0, max: 15_000, interval: 5000 } },
  ])('goes from 0 to a whole step above $highest kg', ({ highest, axis }) => {
    expect(volumeAxis({ squat: [volumePoint(highest)], curl: [volumePoint(0.25)] })).toEqual(axis);
    expect(volumeScale.axis({ squat: [volumePoint(highest)] })).toEqual(axis);
  });

  it('draws the volume, and keeps the change as a text', () => {
    const point = volumePoint(1440, 33.3);
    expect(volumeScale.height(point)).toBe(1440);
    expect(volumeScale.formatChange?.(point, 'en')).toBe('+33.3%');
  });

  it('has its labels in kg, from 0, with the thousands apart', () => {
    const labels = (language: string) =>
      [0, 1500, 12_000].map((volume) => volumeScale.formatAxisLabel(volume, language).replaceAll('\u00a0', ' '));
    expect(labels('en')).toEqual(['0 kg', '1,500 kg', '12,000 kg']);
    // Polish sets the thousands apart from five digits on.
    expect(labels('pl')).toEqual(['0 kg', '1500 kg', '12 000 kg']);
  });
});

// Task 103, AC-11
describe('formatVolume', () => {
  it.each([
    { volume: 787.5, english: '788 kg', polish: '788 kg' },
    { volume: 787.49, english: '787 kg', polish: '787 kg' },
    { volume: 0.25, english: '1 kg', polish: '1 kg' },
    { volume: 1440, english: '1,440 kg', polish: '1440 kg' },
    { volume: 12_358.5, english: '12,359 kg', polish: '12 359 kg' },
  ])('writes $volume kg in whole kilograms, at least 1', ({ volume, english, polish }) => {
    expect(formatVolume(volume, 'en').replaceAll('\u00a0', ' ')).toBe(english);
    expect(formatVolume(volume, 'pl').replaceAll('\u00a0', ' ')).toBe(polish);
  });
});

// Task 129, AC-18
describe('weightLiftedScale', () => {
  const pointOf = (weightLifted: number) => ({ date: '2026-12-07', weightLifted });

  it('draws the weight lifted, in kg from 0 to a whole step above the most, without a change', () => {
    expect(weightLiftedScale.height(pointOf(4520.5))).toBe(4520.5);
    expect(weightLiftedScale.axis({ winter: [pointOf(4520.5), pointOf(3900)], summer: [pointOf(60)] })).toEqual({
      min: 0,
      max: 5000,
      interval: 1000,
    });
    expect(weightLiftedScale.formatAxisLabel(5000, 'en').replaceAll('\u00a0', ' ')).toBe('5,000 kg');
    expect(weightLiftedScale.formatChange).toBeNull();
  });
});

// Task 129, AC-18
describe('formatWeightLifted', () => {
  it.each([
    { weightLifted: 4520.5, english: '4,520.5 kg', polish: '4520,5 kg' },
    { weightLifted: 498.25, english: '498.25 kg', polish: '498,25 kg' },
    { weightLifted: 0.25, english: '0.25 kg', polish: '0,25 kg' },
    { weightLifted: 12_358, english: '12,358 kg', polish: '12 358 kg' },
  ])('writes $weightLifted kg exactly', ({ weightLifted, english, polish }) => {
    expect(formatWeightLifted(weightLifted, 'en').replaceAll('\u00a0', ' ')).toBe(english);
    expect(formatWeightLifted(weightLifted, 'pl').replaceAll('\u00a0', ' ')).toBe(polish);
  });
});

// Task 78, AC-17, and task 85
describe('ftpAxis', () => {
  const pointOf = (wattsPerKilogram: number) => ({ date: '2026-12-07', watts: 265, wattsPerKilogram });

  // Task 85, AC-2. The ends are exact: a rounding error would show in the labels, or move an end by a step.
  it.each([
    { results: [3.2, 3.22], axis: { min: 2.9, max: 3.5, interval: 0.1 } },
    { results: [3.15], axis: { min: 2.9, max: 3.4, interval: 0.1 } },
    { results: [2.84, 3.31], axis: { min: 2.8, max: 3.4, interval: 0.1 } },
    { results: [3, 3.5], axis: { min: 3, max: 3.5, interval: 0.1 } },
    { results: [2.67, 2.8, 2.92, 3.15], axis: { min: 2.6, max: 3.2, interval: 0.1 } },
    { results: [2.5, 4], axis: { min: 2.5, max: 4, interval: 0.5 } },
  ])('covers at least 0.5 W/kg, on whole steps, around $results', ({ results, axis }) => {
    expect(ftpAxis({ ftp: results.map(pointOf) })).toEqual(axis);
  });

  // Task 85, AC-1
  it('has the height of the W/kg, with no change', () => {
    expect(ftpScale.height(pointOf(3.23))).toBe(3.23);
    expect(ftpScale.formatChange).toBeNull();
  });

  // Task 85, AC-3
  it.each([
    { label: 3.2, english: '3.2 W/kg', polish: '3,2 W/kg' },
    { label: 3, english: '3.0 W/kg', polish: '3,0 W/kg' },
  ])('has the label $english', ({ label, english, polish }) => {
    expect(ftpScale.formatAxisLabel(label, 'en')).toBe(english);
    expect(ftpScale.formatAxisLabel(label, 'pl')).toBe(polish);
  });
});

// Task 91, AC-19
describe('loadAxis', () => {
  const valuesOf = (...values: number[]) => ({
    form: values.map((value, index) => ({ date: `2026-12-${10 + index}`, value })),
  });

  it.each([
    { what: 'a negative form', values: [42, 65, -23], axis: { min: -40, max: 80, interval: 20 } },
    { what: 'a form just below 0', values: [30, 31, -1], axis: { min: -10, max: 40, interval: 10 } },
    { what: 'only positive values', values: [42, 65, 12], axis: { min: 0, max: 80, interval: 20 } },
    { what: 'a value on a step, which gets room above it', values: [40], axis: { min: 0, max: 50, interval: 10 } },
    { what: 'only 0', values: [0, 0], axis: { min: 0, max: 1, interval: 1 } },
    { what: 'nothing above 0', values: [0, -3], axis: { min: -3, max: 1, interval: 1 } },
  ])('includes 0 and has whole steps, for $what', ({ values, axis }) => {
    const { min, max, interval } = loadAxis(valuesOf(...values));

    // Never -0, which would be written "-0".
    expect({ min: min + 0, max, interval }).toEqual(axis);
    expect(loadScale.formatAxisLabel(min, 'en')).not.toBe('-0');
  });

  it('writes whole numbers without a unit, and has no change', () => {
    expect(loadScale.formatAxisLabel(-20, 'en')).toBe('-20');
    expect(loadScale.height({ date: '2026-12-17', value: -23 })).toBe(-23);
    expect(loadScale.formatChange).toBeNull();
  });
});

// Task 93, AC-14
describe('the axis with a trend', () => {
  const averages = { weight: [point('2026-12-05', 80, 0), point('2026-12-12', 84, 5)] };
  const results = [3, 3.5].map((wattsPerKilogram) => ({ date: '2026-12-07', wattsPerKilogram }));
  const kilometers = [900, 64].map((kilometers) => ({ date: '2026-01-01', kilometers }));

  it.each([
    // Task 107, AC-3
    { scale: 'kg', axis: weightScale.axis(averages, [79.9, 84.1]), ends: { min: 79, max: 85, interval: 1 } },
    { scale: 'W/kg', axis: ftpAxis({ ftp: results }, [2.94, 3.56]), ends: { min: 2.8, max: 3.6, interval: 0.2 } },
    // From 0 whatever the trend does.
    {
      scale: 'km',
      axis: distanceAxis({ total: kilometers }, [1050, -150]),
      ends: { min: 0, max: 1200, interval: 200 },
    },
    {
      scale: 'load',
      axis: loadAxis({ form: [{ date: '2026-12-07', value: 40 }] }, [-12, 52]),
      ends: { min: -20, max: 60, interval: 20 },
    },
  ])('has room for an end above and one below every point, in $scale', ({ axis, ends }) => {
    expect(axis).toEqual(ends);
  });

  it('is the points alone when the trend is among them', () => {
    expect(weightScale.axis(averages, [80.1, 83.9])).toEqual(weightScale.axis(averages));
    expect(ftpAxis({ ftp: results }, [3.1, 3.4])).toEqual(ftpAxis({ ftp: results }));
    expect(distanceAxis({ total: kilometers }, [800, 100])).toEqual(distanceAxis({ total: kilometers }));
  });
});

describe('dateAxis', () => {
  it('runs from the first point to the last', () => {
    expect(dateAxis(chartDates(chart))).toEqual({ min: day('2026-12-05'), max: day('2026-12-19'), isLong: false });
  });

  it('gives a single date three days on each side', () => {
    expect(dateAxis(['2026-12-05'])).toEqual({ min: day('2026-12-02'), max: day('2026-12-08'), isLong: false });
  });

  // Task 76, AC-8
  it('has room at each end for half a bar, around a single date too', () => {
    const halfWeek = 3.5 * 86_400_000;
    expect(dateAxis(['2026-12-07', '2026-12-14'], halfWeek)).toEqual({
      min: day('2026-12-07') - halfWeek,
      max: day('2026-12-14') + halfWeek,
      isLong: false,
    });
    expect(dateAxis(['2026-12-07'], halfWeek)).toEqual({
      min: day('2026-12-07') - halfWeek,
      max: day('2026-12-07') + halfWeek,
      isLong: false,
    });
  });

  it('is long past a year', () => {
    expect(dateAxis(['2025-12-19', '2026-12-19']).isLong).toBe(false);
    expect(dateAxis(['2024-12-19', '2026-12-19']).isLong).toBe(true);
  });
});

describe('texts', () => {
  it.each([
    { change: 0.4, english: '+0.4%', polish: '+0,4%' },
    { change: 0, english: '0.0%', polish: '0,0%' },
    { change: -0, english: '0.0%', polish: '0,0%' },
    { change: -1.7, english: '-1.7%', polish: '-1,7%' },
    { change: 1234.5, english: '+1234.5%', polish: '+1234,5%' },
  ])('writes a change of $change', ({ change, english, polish }) => {
    expect(formatChange(change, 'en')).toBe(english);
    expect(formatChange(change, 'pl')).toBe(polish);
  });

  it('writes the axes', () => {
    expect(formatAxisDate(day('2026-12-05'), 'day', 'en')).toBe('Dec 5');
    expect(formatAxisDate(day('2026-12-05'), 'day', 'pl')).toBe('5 gru');
    expect(formatAxisDate(day('2026-12-05'), 'month', 'en')).toBe('Dec 2026');
    // Task 87, AC-12
    expect(formatAxisDate(day('2026-01-01'), 'year', 'en')).toBe('2026');
    expect(formatAxisDate(day('2026-01-01'), 'year', 'pl')).toBe('2026');
  });
});
