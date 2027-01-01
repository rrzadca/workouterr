import {
  extremesOf,
  formatAxisTime,
  formatMomentTime,
  heartRateAxis,
  nearestMoment,
  recordingLine,
  timeAxis,
} from './recording-line';

const point = (seconds: number, heartRate: number | null) => ({ seconds, heartRate });
const lineOf = (...stretches: ReturnType<typeof point>[][]) =>
  recordingLine(
    stretches.map((points) => ({ points })),
    ({ heartRate }) => heartRate,
  );
const minutes = (count: number) => count * 60;
const hours = (count: number) => count * 3600;

// Task 124
describe('recordingLine', () => {
  // AC-6
  it('breaks at a pause and keeps the nulls inside a stretch', () => {
    const { rows, lastSeconds } = lineOf(
      [point(0, 100), point(10, null), point(20, 110), point(30, 112)],
      [point(90, 90), point(100, 95)],
    );

    expect(rows).toEqual([
      [0, 100],
      [10, null],
      [20, 110],
      [30, 112],
      [30, null],
      [90, 90],
      [100, 95],
    ]);
    expect(lastSeconds).toBe(100);
  });

  // AC-6
  it('knows which values stand alone: between two gaps, or at an end beside one', () => {
    const { rows, loneRows } = lineOf(
      [point(0, 100), point(10, null), point(20, 110), point(30, null), point(40, 120), point(50, 121)],
      [point(90, 90)],
      [point(150, 95), point(160, 96)],
    );

    expect([...loneRows].map((index) => rows[index])).toEqual([
      [0, 100],
      [20, 110],
      [90, 90],
    ]);
  });

  it('has the moments with a value, and ends with the recording, not with the last value', () => {
    const { moments, lastSeconds } = lineOf([point(5, null), point(10, 100)], [point(60, 120), point(70, null)]);

    expect(moments).toEqual([
      { seconds: 10, value: 100 },
      { seconds: 60, value: 120 },
    ]);
    expect(lastSeconds).toBe(70);
  });

  it.each([[[]], [[point(0, null), point(10, null)]]])('has no moment without a value', (points) => {
    expect(lineOf(points).moments).toEqual([]);
  });
});

// AC-7
describe('heartRateAxis', () => {
  it.each([
    { values: [92, 171, 130], axis: { min: 80, max: 180, interval: 20 } },
    { values: [140, 142], axis: { min: 120, max: 170, interval: 10 } },
    { values: [140], axis: { min: 120, max: 160, interval: 10 } },
  ])('goes around $values in round steps, over at least 40', ({ values, axis }) => {
    expect(heartRateAxis(values)).toEqual(axis);
    expect(axis.max - axis.min).toBeGreaterThanOrEqual(40);
  });
});

// AC-8
describe('timeAxis', () => {
  it.each([
    { recording: '18 minutes', last: minutes(18), labels: ['0:00', '0:05', '0:10', '0:15'] },
    { recording: '2:05:30', last: hours(2) + 330, labels: ['0:00', '0:30', '1:00', '1:30', '2:00'] },
    { recording: '6 hours', last: hours(6), labels: ['0:00', '1:00', '2:00', '3:00', '4:00', '5:00', '6:00'] },
    { recording: '40 seconds', last: 40, labels: ['0:00'] },
    { recording: '100 hours', last: hours(100), labels: ['0:00', '24:00', '48:00', '72:00', '96:00'] },
  ])('names a few round times of $recording, and ends with it', ({ last, labels }) => {
    const { max, labelled } = timeAxis(last);

    expect(max).toBe(last);
    expect(labelled.map(formatAxisTime)).toEqual(labels);
  });

  it('is a minute long for a single moment', () => {
    expect(timeAxis(0)).toEqual({ max: 60, labelled: [0, 60] });
  });
});

describe('nearestMoment', () => {
  const moments = [0, 10, 100].map((seconds) => ({ seconds, value: 100 + seconds }));

  // AC-9: between 10 and 100 is a gap.
  it.each([
    [-50, 0],
    [4, 0],
    [5, 0],
    [6, 10],
    [54, 10],
    [56, 100],
    [500, 100],
  ])('at %i s is the one at %i s', (seconds, nearest) => {
    expect(nearestMoment(moments, seconds)?.seconds).toBe(nearest);
  });

  it('is null without moments', () => {
    expect(nearestMoment([], 10)).toBeNull();
  });
});

describe('extremesOf', () => {
  // AC-16
  it('gives the lowest and the highest, each at its first time', () => {
    const moments = [100, 92, 171, 92, 171].map((value, index) => ({ seconds: index * 10, value }));

    expect(extremesOf(moments)).toEqual({ lowest: { seconds: 10, value: 92 }, highest: { seconds: 20, value: 171 } });
  });
});

describe('the times', () => {
  it.each([
    [0, '0:00', '0:00:00'],
    [70, '0:01', '0:01:10'],
    [3735, '1:02', '1:02:15'],
    [45_296, '12:34', '12:34:56'],
  ])('%i s are %s on the axis and %s in the reading', (seconds, onAxis, inReading) => {
    expect(formatAxisTime(seconds)).toBe(onAxis);
    expect(formatMomentTime(seconds)).toBe(inReading);
  });
});
