import { formatDecimal } from '../../core/utils/format';
import { dayMs } from '../../core/utils/week';
import type { ChartPoint, ChartPoints, ChartScale, ChartTrend, ChartTrends, PointSpan, ValueAxis } from './chart-line';

// What a chart works out in the browser: which points a tap shows and where, and where the axes end. The points
// themselves, the totals, the averages and the changes are the API's. Dates are the API's (`2026-12-19`), which sort as
// text; times are midnight UTC of a date, as in `week.ts`.

// How an axis around its values, not from 0, is worked out: in whole small units, which the API's decimals are, and
// divided only at the end, as a rounding error in the decimals would move an end by a step.
interface AxisAroundValues {
  readonly unitsInOne: number;
  // Both in those small units. The least the axis covers, so a small change doesn't look like a cliff.
  readonly leastShown: number;
  // As fine as the labels are written.
  readonly smallestStep: number;
}
// At least 0.5 W/kg, in steps of at least 0.1.
const ftpAxisShape: AxisAroundValues = { unitsInOne: 100, leastShown: 50, smallestStep: 10 };
// At least 4 kg or 4 cm, in whole ones.
const bodyAxisShape: AxisAroundValues = { unitsInOne: 10, leastShown: 40, smallestStep: 10 };
const mostSteps = 6;
const longSpanDays = 366;
// Between the vertical line and the box beside it, in pixels.
const boxGap = 12;
// Either side of a single date, which has no span of its own.
const singleDateMargin = 3 * dayMs;

export interface ChangePoint extends ChartPoint {
  readonly changePercent: number;
}

// A day's volume in kg, exact, and its change since the line's first point.
export interface VolumePoint extends ChangePoint {
  readonly volume: number;
}

// A week's average weight in kg or a measure in cm, and its change since the line's first point.
export interface BodyPoint extends ChangePoint {
  readonly value: number;
}

// The weight lifted in a session in kg, exact.
export interface WeightLiftedPoint extends ChartPoint {
  readonly weightLifted: number;
}

export interface DistancePoint extends ChartPoint {
  readonly kilometers: number;
}

export interface FtpPoint extends ChartPoint {
  readonly wattsPerKilogram: number;
}

// A training load, or what is worked out from loads: whole numbers without a unit, below 0 too.
export interface LoadPoint extends ChartPoint {
  readonly value: number;
}

// The trends of a chart, in the order of the legend, whichever way the page gives them.
export function trendsOf(trend: ChartTrends): readonly ChartTrend[] {
  return [trend ?? []].flat();
}

// Every date with a point, once, oldest first.
export function chartDates(chart: ChartPoints<string, ChartPoint>) {
  return [...new Set(everyPoint(chart).map(({ date }) => date))].sort();
}

// The date nearest to a moment on the axis; of two equally near, the earlier. Null without dates.
export function nearestDate(dates: readonly string[], time: number) {
  const distance = (date: string) => Math.abs(Date.parse(date) - time);
  return dates.reduce<string | null>(
    (nearest, date) => (nearest === null || distance(date) < distance(nearest) ? date : nearest),
    null,
  );
}

// Each line's last point up to the date; null for a line that hasn't started by then.
export function pointsAt<Id extends string, Point extends ChartPoint>(
  chart: ChartPoints<Id, Point>,
  date: string,
): { id: Id; point: Point | null }[] {
  return (Object.keys(chart) as Id[]).map((id) => ({
    id,
    point: chart[id].filter((point) => point.date <= date).at(-1) ?? null,
  }));
}

// Where the box at the tapped date starts, in pixels: beside the vertical line, on the side with more room, and never
// past an edge of the chart, even if it then covers the line.
export function boxLeft(lineX: number, boxWidth: number, chartWidth: number) {
  const beside = lineX < chartWidth / 2 ? lineX + boxGap : lineX - boxGap - boxWidth;
  return Math.max(0, Math.min(beside, chartWidth - boxWidth));
}

// The distance axis: from 0 to the first whole step above the longest one. A trend that goes below 0 is cut there.
export function distanceAxis(chart: ChartPoints<string, DistancePoint>, trendHeights: readonly number[] = []) {
  return axisFromZero([...everyPoint(chart).map(({ kilometers }) => kilometers), ...trendHeights]);
}

// The volume axis, the same in kg: a line twice as high is twice the volume.
export function volumeAxis(chart: ChartPoints<string, VolumePoint>, trendHeights: readonly number[] = []) {
  return axisFromZero([...everyPoint(chart).map(({ volume }) => volume), ...trendHeights]);
}

// The axis of the weight lifted in a session, the same.
export function weightLiftedAxis(chart: ChartPoints<string, WeightLiftedPoint>, trendHeights: readonly number[] = []) {
  return axisFromZero([...everyPoint(chart).map(({ weightLifted }) => weightLifted), ...trendHeights]);
}

// The FTP axis: around the results, not from 0, where a season's rise would be a flat line.
export function ftpAxis(chart: ChartPoints<string, FtpPoint>, trendHeights: readonly number[] = []) {
  return axisAround(
    [...everyPoint(chart).map(({ wattsPerKilogram }) => wattsPerKilogram), ...trendHeights],
    ftpAxisShape,
  );
}

// The axis of the weight, and that of the measures: around the values, as the FTP's.
export function bodyAxis(chart: ChartPoints<string, BodyPoint>, trendHeights: readonly number[] = []) {
  return axisAround([...everyPoint(chart).map(({ value }) => value), ...trendHeights], bodyAxisShape);
}

// The axis of the loads: always with 0, and below it when a value is. From the whole step at or below the lowest one to
// the first above the highest.
export function loadAxis(chart: ChartPoints<string, LoadPoint>, trendHeights: readonly number[] = []) {
  const values = [...everyPoint(chart).map(({ value }) => value), ...trendHeights];
  const lowest = Math.min(0, ...values);
  const highest = Math.max(0, ...values);
  return axisInSteps((interval) => ({
    min: Math.floor(lowest / interval) * interval,
    max: (Math.floor(highest / interval) + 1) * interval,
  }));
}

// A narrower range than the least shown is widened evenly on both sides; both ends are whole steps.
export function axisAround(
  heights: readonly number[],
  { unitsInOne, leastShown, smallestStep }: AxisAroundValues,
): ValueAxis {
  const units = heights.map((height) => Math.round(height * unitsInOne));
  const lowest = Math.min(...units);
  const highest = Math.max(...units);
  const room = Math.max(0, leastShown - (highest - lowest)) / 2;
  const { min, max, interval } = axisInSteps(
    (interval) => ({
      min: Math.floor((lowest - room) / interval) * interval,
      max: Math.ceil((highest + room) / interval) * interval,
    }),
    smallestStep,
  );
  return { min: min / unitsInOne, max: max / unitsInOne, interval: interval / unitsInOne };
}

// From 0 to the first whole step above the highest one: twice as high is twice as much.
export function axisFromZero(heights: readonly number[]) {
  const highest = Math.max(0, ...heights);
  return axisInSteps((interval) => ({ min: 0, max: (Math.floor(highest / interval) + 1) * interval }));
}

// An axis worked out here because ECharts puts a label at each end as well as on its own steps, which can be side by
// side. The step is the smallest of 1, 2, 5, 10, 20, 50, … times `smallestStep` that needs few enough labels.
function axisInSteps(endsFor: (interval: number) => Pick<ValueAxis, 'min' | 'max'>, smallestStep = 1): ValueAxis {
  for (let magnitude = smallestStep; ; magnitude *= 10) {
    for (const interval of [magnitude, 2 * magnitude, 5 * magnitude]) {
      const { min, max } = endsFor(interval);
      if ((max - min) / interval <= mostSteps) {
        return { min, max, interval };
      }
    }
  }
}

// The date axis: from the first point to the last, with `room` (in ms) before and after them, for the halves of the first
// and the last bar. `isLong` past a year, when a day and a month would repeat.
export function dateAxis(dates: readonly string[], room = 0) {
  const first = Date.parse(dates[0]);
  const last = Date.parse(dates[dates.length - 1]);
  const margin = first === last ? room || singleDateMargin : room;
  return { min: first - margin, max: last + margin, isLong: last - first > longSpanDays * dayMs };
}

// A change as the box and the table write it: always one decimal, as the API rounds it, with its sign
// ("+0.4%", "0.0%", "-1.7%").
export function formatChange(changePercent: number, language: string) {
  return percentFormat(language, 1).format(changePercent);
}

// A label of the distance axis ("50 km").
export function formatAxisDistance(kilometers: number, language: string) {
  return new Intl.NumberFormat(language, { style: 'unit', unit: 'kilometer', useGrouping: false }).format(kilometers);
}

// A volume as the box and the table write it: whole kilograms, halves up, and never "0 kg", as a point has a volume
// ("1,440 kg"; Polish sets the thousands apart from five digits on).
export function formatVolume(volume: number, language: string) {
  return formatAxisKilograms(Math.max(1, Math.round(volume)), language);
}

// The weight lifted in a session as the box and the table write it: exact, like in the session's details ("4,520.5 kg").
export function formatWeightLifted(weightLifted: number, language: string) {
  return new Intl.NumberFormat(language, { style: 'unit', unit: 'kilogram', maximumFractionDigits: 2 }).format(
    weightLifted,
  );
}

// A label of the volume's axis and of the weight's, whose steps are whole ("1,500 kg").
export function formatAxisKilograms(kilograms: number, language: string) {
  return new Intl.NumberFormat(language, { style: 'unit', unit: 'kilogram' }).format(kilograms);
}

// A label of the measures' axis, whose steps are whole ("86 cm").
export function formatAxisCentimetres(centimetres: number, language: string) {
  return new Intl.NumberFormat(language, { style: 'unit', unit: 'centimeter' }).format(centimetres);
}

// A label of the FTP axis, always with one decimal ("3.0 W/kg"). `Intl` has no watts, so the unit is written here.
export function formatAxisWattsPerKilogram(wattsPerKilogram: number, language: string) {
  const oneDecimal = { minimumFractionDigits: 1, maximumFractionDigits: 1 };
  return `${new Intl.NumberFormat(language, oneDecimal).format(wattsPerKilogram)} W/kg`;
}

// What a label of the date axis names: "Dec 5", "Dec 2026" or "2026".
export type NamedSpan = 'day' | 'month' | 'year';

const axisDateFormats: Readonly<Record<NamedSpan, Intl.DateTimeFormatOptions>> = {
  day: { month: 'short', day: 'numeric' },
  month: { month: 'short', year: 'numeric' },
  year: { year: 'numeric' },
};

export function formatAxisDate(time: number, named: NamedSpan, language: string) {
  return new Intl.DateTimeFormat(language, { ...axisDateFormats[named], timeZone: 'UTC' }).format(time);
}

// Each week's average weight, in kg. The change stays beside it as a text, as beside a measure.
export const weightScale: ChartScale<BodyPoint> = {
  height: ({ value }) => value,
  axis: bodyAxis,
  formatAxisLabel: formatAxisKilograms,
  formatChange: ({ changePercent }, language) => formatChange(changePercent, language),
  pointSpan: 'day',
};

// The body measures, in cm, on one axis.
export const measuresScale: ChartScale<BodyPoint> = { ...weightScale, formatAxisLabel: formatAxisCentimetres };

// Kilograms from 0, of a day's sets. The change stays beside them as a text.
export const volumeScale: ChartScale<VolumePoint> = {
  height: ({ volume }) => volume,
  axis: volumeAxis,
  formatAxisLabel: formatAxisKilograms,
  formatChange: ({ changePercent }, language) => formatChange(changePercent, language),
  pointSpan: 'day',
};

// Kilograms from 0, of a whole session. No change: on a line of several routines it would compare a leg day with an arm day.
export const weightLiftedScale: ChartScale<WeightLiftedPoint> = {
  height: ({ weightLifted }) => weightLifted,
  axis: weightLiftedAxis,
  formatAxisLabel: formatAxisKilograms,
  formatChange: null,
  pointSpan: 'day',
};

// Kilometres from 0, of a week, a month or a year a point.
export function distanceScale(pointSpan: PointSpan): ChartScale<DistancePoint> {
  return {
    height: ({ kilometers }) => kilometers,
    axis: distanceAxis,
    formatAxisLabel: formatAxisDistance,
    formatChange: null,
    pointSpan,
  };
}

// The FTP in W/kg, at the dates of the tests.
export const ftpScale: ChartScale<FtpPoint> = {
  height: ({ wattsPerKilogram }) => wattsPerKilogram,
  axis: ftpAxis,
  formatAxisLabel: formatAxisWattsPerKilogram,
  formatChange: null,
  pointSpan: 'day',
};

// Fitness and form.
export const loadScale: ChartScale<LoadPoint> = {
  height: ({ value }) => value,
  axis: loadAxis,
  formatAxisLabel: formatDecimal,
  formatChange: null,
  pointSpan: 'day',
};

function everyPoint<Point extends ChartPoint>(chart: ChartPoints<string, Point>) {
  return Object.values(chart).flat();
}

// The unit, not `style: 'percent'`, which would multiply by 100.
function percentFormat(language: string, decimals: number) {
  return new Intl.NumberFormat(language, {
    style: 'unit',
    unit: 'percent',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    signDisplay: 'exceptZero',
    useGrouping: false,
  });
}
