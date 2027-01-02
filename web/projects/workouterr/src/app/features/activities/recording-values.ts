import type { ActivityRecordingResponse, RecordingPointResponse } from '@workouterr/api-client';
import { formatDecimal } from '../../core/utils/format';
import { axisFromZero } from '../charts/chart-format';
import type { ValueAxis } from '../charts/chart-line';
import { type LineColour, lineColours, lineLooks } from '../charts/line-looks';
import {
  extremesOf,
  formatMomentTime,
  heartRateAxis,
  isRunningPace,
  lineWithin,
  paceAxis,
  type RecordingLine,
  recordingLine,
  type RecordingMoment,
} from '../charts/recording-line';
import { formatDurationSeconds } from '../history/history-format';
import {
  type CadenceKind,
  formatCadence,
  formatHeartRate,
  formatPace,
  formatPower,
  formatSpeed,
  type TextFormat,
} from './activity-format';

// What is drawn of an activity's recording (project scope, Strava → Activities in the history): which values, in which
// units, on which axes. The API answers every value in one unit; the sport decides the one on screen.

export type RecordedValueName = 'heartRate' | 'power' | 'cadence' | 'speed';

// One value's chart, with its texts in the language on screen.
export interface RecordedValue {
  readonly name: RecordedValueName;
  readonly title: string;
  // The title with the average, or the title alone without one.
  readonly header: string;
  // The number the header reads, in the unit on screen; null without one.
  readonly average: number | null;
  readonly colourToken: string;
  // In the unit on screen.
  readonly line: RecordingLine;
  readonly valueAxis: ValueAxis;
  readonly formatAxisLabel: (value: number) => string;
  // Every label of the axis, for the room the charts share.
  readonly axisLabels: readonly string[];
  // A marked value, as the header has it.
  readonly formatReading: (value: number) => string;
  // In place of the drawing, for screen readers.
  readonly sentence: string;
}

// How one value is read from a point, drawn and written.
interface ValueShape {
  readonly name: RecordedValueName;
  // Its title's key and, with "Sentence", its sentence's.
  readonly textKey: string;
  readonly colour: LineColour;
  readonly valueOf: (point: RecordingPointResponse) => number | null;
  // Undefined from an API older than the averages (task 135).
  readonly averageOf: (recording: ActivityRecordingResponse) => number | null | undefined;
  // From the API's unit, which a point and the average share, to the one on screen.
  readonly toShown: (value: number) => number;
  // Whether a value is worth a chart: one without any such has none.
  readonly counts: (value: number) => boolean;
  readonly axis: (values: readonly number[]) => ValueAxis;
  readonly format: (value: number, format: TextFormat) => string;
  // The sentence's own parts: the time and the length are in every one.
  readonly sentenceParts: (moments: readonly RecordingMoment[], format: TextFormat) => Record<string, string>;
}

// What a marked moment without a value reads.
export const noReading = '–';

const metersPerSecondToKilometersPerHour = 3.6;
const feet = 2;

type Movement = 'bike' | 'run' | 'walk';

// Strava's sport types. The API has the ones on foot too (`OnFootSports`). Any other sport, or none, has neutral units.
const movements: Readonly<Record<string, Movement>> = {
  EBikeRide: 'bike',
  EMountainBikeRide: 'bike',
  GravelRide: 'bike',
  Handcycle: 'bike',
  MountainBikeRide: 'bike',
  Ride: 'bike',
  Velomobile: 'bike',
  VirtualRide: 'bike',
  Run: 'run',
  TrailRun: 'run',
  VirtualRun: 'run',
  Hike: 'walk',
  Walk: 'walk',
};

// The charts of a recording, in their order: only the values it has, without those that are 0 all along.
export function recordedValues(
  recording: ActivityRecordingResponse,
  sportType: string | null,
  format: TextFormat,
): RecordedValue[] {
  return shapesOf(sportType).flatMap((shape) => {
    const line = recordingLine(recording.stretches, (point) => {
      const value = shape.valueOf(point);
      return value === null ? null : shape.toShown(value);
    });
    const values = line.moments.map(({ value }) => value);
    if (!values.some(shape.counts)) {
      return [];
    }
    const valueAxis = shape.axis(values);
    const write = (value: number) => shape.format(value, format);
    const title = format.translate(`activities.recording.${shape.textKey}`, {});
    const recordedAverage = shape.averageOf(recording);
    const average = recordedAverage ? shownAverage(shape, recordedAverage) : null;
    return [
      {
        name: shape.name,
        title,
        // Not through `formatReading`, which reads a slow pace as standing: this one is of the whole run.
        header:
          average === null
            ? title
            : format.translate('activities.recording.withAverage', { title, value: write(average) }),
        average,
        colourToken: shape.colour.token,
        line: lineWithin(line, valueAxis.max),
        valueAxis,
        formatAxisLabel: write,
        axisLabels: labelledValues(valueAxis).map(write),
        // Every value counts but for a pace, where the others are standing, or 0, which has a text of its own.
        formatReading: (value: number) => (value === 0 || shape.counts(value) ? write(value) : noReading),
        sentence: format.translate(`activities.recording.${shape.textKey}Sentence`, {
          duration: formatDurationSeconds(line.lastSeconds, format),
          ...shape.sentenceParts(line.moments, format),
        }),
      },
    ];
  });
}

function shapesOf(sportType: string | null): ValueShape[] {
  const movement = sportType !== null && Object.hasOwn(movements, sportType) ? movements[sportType] : null;
  const isOnFoot = movement === 'run' || movement === 'walk';
  const cadenceKind: CadenceKind = isOnFoot ? 'foot' : (movement ?? 'neutral');
  return [heartRateShape, powerShape, cadenceShape(cadenceKind), movement === 'run' ? paceShape : speedShape];
}

// Whole, but for the speed and the pace, whose formats round them. Rounded last, as on foot a cadence is doubled first.
function shownAverage({ name, toShown }: ValueShape, average: number) {
  const shown = toShown(average);
  return name === 'speed' ? shown : Math.round(shown);
}

const asRecorded = (value: number) => value;
const isAboveZero = (value: number) => value > 0;

const heartRateShape: ValueShape = {
  name: 'heartRate',
  textKey: 'heartRate',
  colour: lineColours.red,
  valueOf: ({ heartRate }) => heartRate,
  averageOf: ({ averageHeartRate }) => averageHeartRate,
  toShown: asRecorded,
  counts: isAboveZero,
  axis: heartRateAxis,
  format: formatHeartRate,
  sentenceParts: (moments, format) => {
    const { lowest, highest } = extremesOf(moments);
    return {
      lowest: formatDecimal(lowest.value, format.language),
      highest: formatHeartRate(highest.value, format),
      lowestAt: formatMomentTime(lowest.seconds),
      highestAt: formatMomentTime(highest.seconds),
    };
  },
};

const powerShape: ValueShape = {
  name: 'power',
  textKey: 'power',
  colour: lineLooks.square,
  valueOf: ({ power }) => power,
  averageOf: ({ averagePower }) => averagePower,
  toShown: asRecorded,
  ...fromZero(formatPower),
};

// On foot the device counts one leg, and both are shown.
function cadenceShape(kind: CadenceKind): ValueShape {
  return {
    name: 'cadence',
    textKey: 'cadence',
    colour: lineLooks.diamond,
    valueOf: ({ cadence }) => cadence,
    averageOf: ({ averageCadence }) => averageCadence,
    toShown: kind === 'foot' ? (cadence) => cadence * feet : asRecorded,
    ...fromZero((cadence, format) => formatCadence(cadence, kind, format)),
  };
}

const recordedSpeed: Pick<ValueShape, 'valueOf' | 'averageOf'> = {
  valueOf: ({ speed }) => speed,
  averageOf: ({ averageSpeed }) => averageSpeed,
};

const speedShape: ValueShape = {
  name: 'speed',
  textKey: 'speed',
  colour: lineLooks.triangle,
  ...recordedSpeed,
  toShown: (speed) => speed * metersPerSecondToKilometersPerHour,
  ...fromZero(formatSpeed),
};

// The speed of a run, in seconds per kilometre: endless where it stood still.
const paceShape: ValueShape = {
  name: 'speed',
  textKey: 'pace',
  colour: lineLooks.triangle,
  ...recordedSpeed,
  toShown: (speed) => 1000 / speed,
  counts: isRunningPace,
  axis: paceAxis,
  format: formatPace,
  sentenceParts: (moments, format) => {
    const fastest = extremesOf(moments).lowest;
    return { fastest: formatPace(fastest.value, format), fastestAt: formatMomentTime(fastest.seconds) };
  },
};

// A value whose axis starts at 0. Its lowest isn't worth a word, as it is nearly always 0.
function fromZero(format: ValueShape['format']): Pick<ValueShape, 'counts' | 'axis' | 'format' | 'sentenceParts'> {
  return {
    counts: isAboveZero,
    axis: axisFromZero,
    format,
    sentenceParts: (moments, texts) => {
      const { highest } = extremesOf(moments);
      return { highest: format(highest.value, texts), highestAt: formatMomentTime(highest.seconds) };
    },
  };
}

function labelledValues({ min, max, interval }: ValueAxis) {
  return Array.from({ length: Math.round((max - min) / interval) + 1 }, (_, index) => min + index * interval);
}
