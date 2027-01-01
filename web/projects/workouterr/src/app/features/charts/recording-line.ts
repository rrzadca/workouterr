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
