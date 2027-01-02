import { axisAround } from './chart-format';
import type { ValueAxis } from './chart-line';

// What the chart of an activity's recording works out in the browser, for one of the recorded values: the line with its
// gaps, the axes, the moment a finger finds and how times are written. Times are seconds since the recording's start,
// pauses included.

// A moment the value was recorded at.
export interface RecordingMoment {
  readonly seconds: number;
  readonly value: number;
}

export interface RecordingLine {
  // What is drawn: a null breaks the line, where the value is missing and between two stretches, which a pause parts.
  readonly rows: readonly (readonly [seconds: number, value: number | null])[];
  // The places in `rows` of the values alone between two gaps, which make no line and are drawn as dots.
  readonly loneRows: ReadonlySet<number>;
  // The rows with a value, earliest first.
  readonly moments: readonly RecordingMoment[];
  // The end of the recording, with a value or without.
  readonly lastSeconds: number;
}

export interface TimeAxis {
  // It always starts at 0.
  readonly max: number;
  readonly labelled: readonly number[];
}

// At least 40 beats a minute, in steps of at least 10.
const heartRateAxisShape = { unitsInOne: 1, leastShown: 40, smallestStep: 10 };

// The slowest pace that is still running, in seconds per kilometre: a slower one is standing, or a GPS that drifts.
const slowestPace = 20 * 60;
// How much slower than the median pace the axis goes, so one stop doesn't flatten the run.
const slowestToMedian = 1.5;
const leastPacesShown = 60;
// What a clock is read in: seconds, then whole minutes.
const paceSteps = [5, 10, 15, 30, 60, 120, 300, 600];
const mostPaceSteps = 6;

const minute = 60;
const hour = 60 * minute;
const day = 24 * hour;
const timeSteps = [
  ...[1, 2, 5, 10, 15, 30].map((minutes) => minutes * minute),
  ...[1, 2, 3, 6, 12].map((hours) => hours * hour),
];
const mostTimeSteps = 6;

export function recordingLine<Point extends { readonly seconds: number }>(
  stretches: readonly { readonly points: readonly Point[] }[],
  valueOf: (point: Point) => number | null,
): RecordingLine {
  const rows: (readonly [number, number | null])[] = [];
  for (const { points } of stretches) {
    const last = rows.at(-1);
    if (last) {
      rows.push([last[0], null]);
    }
    rows.push(...points.map((point) => [point.seconds, valueOf(point)] as const));
  }
  const hasValue = (index: number) => (rows[index]?.[1] ?? null) !== null;
  return {
    rows,
    loneRows: new Set(
      rows.flatMap((_, index) => (hasValue(index) && !hasValue(index - 1) && !hasValue(index + 1) ? [index] : [])),
    ),
    moments: rows.flatMap(([seconds, value]) => (value === null ? [] : [{ seconds, value }])),
    lastSeconds: rows.at(-1)?.[0] ?? 0,
  };
}

// Around the values, not from 0, where the line would be nearly flat.
export function heartRateAxis(heartRates: readonly number[]): ValueAxis {
  return axisAround(heartRates, heartRateAxisShape);
}

export const isRunningPace = (pace: number) => pace <= slowestPace;

// The axis of a run's pace: around the values, in steps of a clock, with the faster end at the top. What is slower than
// its slow end is for `lineWithin`. The median is of the paces that are running, and there must be at least one.
export function paceAxis(paces: readonly number[]): ValueAxis {
  const running = paces.filter(isRunningPace).sort((first, second) => first - second);
  const slowestShown = slowestToMedian * medianOf(running);
  const fastest = running[0];
  const slowest = Math.min(Math.max(...paces), slowestShown);
  const room = Math.max(0, leastPacesShown - (slowest - fastest)) / 2;
  const endsFor = (interval: number) => ({
    min: Math.max(0, Math.floor((fastest - room) / interval)) * interval,
    max: Math.min(Math.ceil((slowest + room) / interval), Math.floor(slowestShown / interval)) * interval,
    interval,
  });
  const axes = paceSteps.map(endsFor);
  const axis = axes.find(({ min, max, interval }) => (max - min) / interval <= mostPaceSteps) ?? axes[axes.length - 1];
  return { ...axis, isInverse: true };
}

function medianOf(sorted: readonly number[]) {
  const middle = sorted.length / 2;
  return (sorted[Math.ceil(middle) - 1] + sorted[Math.floor(middle)]) / 2;
}

// The line with what is past the axis's end drawn along that end. Its moments keep their true values.
export function lineWithin(line: RecordingLine, max: number): RecordingLine {
  return {
    ...line,
    rows: line.rows.map(([seconds, value]) => [seconds, value === null ? null : Math.min(value, max)]),
  };
}

// Where a value is drawn: its own height, or the axis's nearer end when it is past it.
export function heightWithin(value: number, { min, max }: ValueAxis) {
  return Math.min(Math.max(value, min), max);
}

// From the start to the end of the recording, so the labels are the round times in it, not its end.
export function timeAxis(lastSeconds: number): TimeAxis {
  // A single moment has no span of its own.
  const max = lastSeconds || minute;
  const step =
    timeSteps.find((seconds) => max / seconds <= mostTimeSteps) ?? Math.ceil(max / mostTimeSteps / day) * day;
  return { max, labelled: Array.from({ length: Math.floor(max / step) + 1 }, (_, index) => index * step) };
}

// Of two equally near, the earlier. Null without moments.
export function nearestMoment(moments: readonly RecordingMoment[], seconds: number) {
  const distance = (moment: RecordingMoment) => Math.abs(moment.seconds - seconds);
  return moments.reduce<RecordingMoment | null>(
    (nearest, moment) => (nearest === null || distance(moment) < distance(nearest) ? moment : nearest),
    null,
  );
}

// The moments of the lowest and the highest value, the first of each. There must be at least one.
export function extremesOf(moments: readonly RecordingMoment[]) {
  return {
    lowest: moments.reduce((lowest, moment) => (moment.value < lowest.value ? moment : lowest)),
    highest: moments.reduce((highest, moment) => (moment.value > highest.value ? moment : highest)),
  };
}

const twoDigits = (value: number) => String(Math.floor(value)).padStart(2, '0');

// A round time on the axis, in hours and minutes (`1:30`).
export function formatAxisTime(seconds: number) {
  return `${Math.floor(seconds / hour)}:${twoDigits((seconds % hour) / minute)}`;
}

// A moment, to the second (`1:02:15`, `0:01:10`).
export function formatMomentTime(seconds: number) {
  return `${formatAxisTime(seconds)}:${twoDigits(seconds % minute)}`;
}
