import { dayMs } from '../../core/utils/week';
import type { ChartPoint, ChartPoints, ChartScale, ValueAxis } from './chart-line';

// What a chart works out in the browser: which points a tap shows and where, and where the axes end. The points
// themselves, the totals, the averages and the changes are the API's. Dates are the API's (`2026-12-19`), which sort as
// text; times are midnight UTC of a date, as in `week.ts`.

// The change axis covers at least this much each way, so a change of 0.1% doesn't look like a cliff.
const leastChangeShown = 2;
// The FTP axis covers at least this many watts, so a rise of 2 W doesn't look like a cliff.
const leastWattsShown = 40;
const mostSteps = 6;
const longSpanDays = 366;
// Between the vertical line and the box beside it, in pixels.
const boxGap = 12;
// Either side of a single date, which has no span of its own.
const singleDateMargin = 3 * dayMs;

export interface ChangePoint extends ChartPoint {
  readonly changePercent: number;
}

export interface DistancePoint extends ChartPoint {
  readonly kilometers: number;
}

export interface FtpPoint extends ChartPoint {
  readonly watts: number;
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

// The change axis: both ends are whole steps.
export function changeAxis(chart: ChartPoints<string, ChangePoint>) {
  const changes = everyPoint(chart).map(({ changePercent }) => changePercent);
  const lowest = Math.min(-leastChangeShown, ...changes);
  const highest = Math.max(leastChangeShown, ...changes);
  return axisInSteps((interval) => ({
    min: Math.floor(lowest / interval) * interval,
    max: Math.ceil(highest / interval) * interval,
  }));
}

// The distance axis: from 0 to the first whole step above the longest one.
export function distanceAxis(chart: ChartPoints<string, DistancePoint>) {
  const longest = Math.max(0, ...everyPoint(chart).map(({ kilometers }) => kilometers));
  return axisInSteps((interval) => ({ min: 0, max: (Math.floor(longest / interval) + 1) * interval }));
}

// The FTP axis: around the results, not from 0, where a rise of 10 W would be a flat line. A narrower range than the least
// shown is widened evenly on both sides; both ends are whole steps.
export function ftpAxis(chart: ChartPoints<string, FtpPoint>) {
  const watts = everyPoint(chart).map((point) => point.watts);
  const lowest = Math.min(...watts);
  const highest = Math.max(...watts);
  const room = Math.max(0, leastWattsShown - (highest - lowest)) / 2;
  return axisInSteps((interval) => ({
    min: Math.floor((lowest - room) / interval) * interval,
    max: Math.ceil((highest + room) / interval) * interval,
  }));
}

// An axis worked out here because ECharts puts a label at each end as well as on its own steps, which can be side by
// side. The step is the smallest of 1, 2, 5, 10, 20, 50, … that needs few enough labels.
function axisInSteps(endsFor: (interval: number) => Pick<ValueAxis, 'min' | 'max'>): ValueAxis {
  for (let magnitude = 1; ; magnitude *= 10) {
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

// A label of the change axis, whose steps are whole ("+2%").
export function formatAxisChange(changePercent: number, language: string) {
  return percentFormat(language, 0).format(changePercent);
}

// A label of the distance axis ("50 km").
export function formatAxisDistance(kilometers: number, language: string) {
  return new Intl.NumberFormat(language, { style: 'unit', unit: 'kilometer', useGrouping: false }).format(kilometers);
}

// A label of the FTP axis ("250 W"), the same in every language: `Intl` has no watts.
export function formatAxisWatts(watts: number) {
  return `${watts} W`;
}

// A label of the date axis: "Dec 5", or "Dec 2026" on a long one.
export function formatAxisDate(time: number, isLong: boolean, language: string) {
  return new Intl.DateTimeFormat(language, {
    month: 'short',
    ...(isLong ? { year: 'numeric' } : { day: 'numeric' }),
    timeZone: 'UTC',
  }).format(time);
}

// How far each point is from its line's first one, in percent, as the API gives it.
export const changeScale: ChartScale<ChangePoint> = {
  height: ({ changePercent }) => changePercent,
  axis: changeAxis,
  formatAxisLabel: formatAxisChange,
  formatChange: ({ changePercent }, language) => formatChange(changePercent, language),
  isMonthly: false,
};

// Kilometres from 0, of a week or of a month a point.
export function distanceScale(isMonthly: boolean): ChartScale<DistancePoint> {
  return {
    height: ({ kilometers }) => kilometers,
    axis: distanceAxis,
    formatAxisLabel: formatAxisDistance,
    formatChange: null,
    isMonthly,
  };
}

// The FTP in watts, at the dates of the tests.
export const ftpScale: ChartScale<FtpPoint> = {
  height: ({ watts }) => watts,
  axis: ftpAxis,
  formatAxisLabel: formatAxisWatts,
  formatChange: null,
  isMonthly: false,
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
