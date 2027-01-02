import {
  extremesOf,
  formatAxisTime,
  formatMomentTime,
  heartRateAxis,
  heightWithin,
  lineWithin,
  nearestMoment,
  paceAxis,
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

// Task 125, AC-7. Paces are seconds per kilometre, so a higher one is slower.
describe('paceAxis', () => {
  const standing = Number.POSITIVE_INFINITY;

  it.each([
    { run: 'without a stop', paces: [290, 300, 312, 345], axis: { min: 285, max: 360, interval: 15 } },
    { run: 'with one pace only', paces: [300, 300], axis: { min: 270, max: 330, interval: 10 } },
  ])('runs around the paces of a run $run, over at least a minute, the faster end at the top', ({ paces, axis }) => {
    expect(paceAxis(paces)).toEqual({ ...axis, isInverse: true });
  });

  it.each([
    { stop: 'standing still', paces: [290, 300, 300, 310, standing] },
    { stop: 'creeping', paces: [290, 300, 300, 310, 2000, 5000, 9000, 9000, 9000] },
    { stop: 'walking', paces: [290, 300, 300, 310, 700] },
  ])('ends at most at 1.5 times the median pace, which leaves out standing: $stop', ({ paces }) => {
    expect(paceAxis(paces).max).toBe(450);
  });

  it('has steps a clock has, and few of them', () => {
    const steps = [5, 10, 15, 30, 60, 120, 300, 600];
    for (const median of [150, 237, 300, 421, 600, 1100]) {
      for (const fastest of [20, 0.5 * median, 0.9 * median, median]) {
        const { min, max, interval } = paceAxis([fastest, median, median, standing]);
        expect(steps).toContain(interval);
        expect((max - min) / interval).toBeLessThanOrEqual(6);
        expect(max).toBeGreaterThan(min);
        expect(max).toBeLessThanOrEqual(1.5 * median);
        expect(min % interval).toBe(0);
        expect(max % interval).toBe(0);
      }
    }
  });
});

// Task 125, AC-7
describe('lineWithin', () => {
  it('draws what is past the end along it, and keeps the true values of the moments', () => {
    const line = lineOf([point(0, 300), point(10, null), point(20, Number.POSITIVE_INFINITY)]);
    const within = lineWithin(line, 450);

    expect(within.rows).toEqual([
      [0, 300],
      [10, null],
      [20, 450],
    ]);
    expect(within.moments).toBe(line.moments);
  });
});

// Task 136, AC-3
describe('heightWithin', () => {
  it.each([
    { value: 330, height: 330 },
    { value: 270, height: 270 },
    { value: 200, height: 270 },
    { value: 900, height: 450 },
  ])('keeps $value between the ends of the axis', ({ value, height }) => {
    expect(heightWithin(value, { min: 270, max: 450, interval: 30, isInverse: true })).toBe(height);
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
