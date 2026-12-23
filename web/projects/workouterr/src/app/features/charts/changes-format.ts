import { dayMs } from '../../core/utils/week';
import type { ChartPoint, ChartPoints } from './chart-line';

// What a chart of changes works out in the browser: which points a tap shows and where, and where the axes end. The
// points themselves, the averages and the changes are the API's. Dates are the API's (`2026-12-19`), which sort as
// text; times are midnight UTC of a date, as in `week.ts`.

// The change axis covers at least this much each way, so a change of 0.1% doesn't look like a cliff.
const leastChangeShown = 2;
const mostSteps = 6;
const longSpanDays = 366;
// Between the vertical line and the box beside it, in pixels.
const boxGap = 12;
// Either side of a single date, which has no span of its own.
const singleDateMargin = 3 * dayMs;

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
export function pointsAt<Name extends string, Point extends ChartPoint>(
  chart: ChartPoints<Name, Point>,
  date: string,
): { name: Name; point: Point | null }[] {
  return (Object.keys(chart) as Name[]).map((name) => ({
    name,
    point: chart[name].filter((point) => point.date <= date).at(-1) ?? null,
  }));
}

// Where the box at the tapped date starts, in pixels: beside the vertical line, on the side with more room, and never
// past an edge of the chart, even if it then covers the line.
export function boxLeft(lineX: number, boxWidth: number, chartWidth: number) {
  const beside = lineX < chartWidth / 2 ? lineX + boxGap : lineX - boxGap - boxWidth;
  return Math.max(0, Math.min(beside, chartWidth - boxWidth));
}

// The change axis: its ends, and the step between its labels. Worked out here because ECharts puts a label at each end
// as well as on its own steps, which can be side by side. The step is the smallest of 1, 2, 5, 10, 20, 50, … that
// needs few enough labels, and both ends are whole steps.
export function changeAxis(chart: ChartPoints<string, ChartPoint>) {
  const changes = everyPoint(chart).map(({ changePercent }) => changePercent);
  const lowest = Math.min(-leastChangeShown, ...changes);
  const highest = Math.max(leastChangeShown, ...changes);
  for (let magnitude = 1; ; magnitude *= 10) {
    for (const interval of [magnitude, 2 * magnitude, 5 * magnitude]) {
      const min = Math.floor(lowest / interval) * interval;
      const max = Math.ceil(highest / interval) * interval;
      if ((max - min) / interval <= mostSteps) {
        return { min, max, interval };
      }
    }
  }
}

// The date axis: from the first point to the last. `isLong` past a year, when a day and a month would repeat.
export function dateAxis(dates: readonly string[]) {
  const first = Date.parse(dates[0]);
  const last = Date.parse(dates[dates.length - 1]);
  return first === last
    ? { min: first - singleDateMargin, max: last + singleDateMargin, isLong: false }
    : { min: first, max: last, isLong: last - first > longSpanDays * dayMs };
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

// A label of the date axis: "Dec 5", or "Dec 2026" on a long one.
export function formatAxisDate(time: number, isLong: boolean, language: string) {
  return new Intl.DateTimeFormat(language, {
    month: 'short',
    ...(isLong ? { year: 'numeric' } : { day: 'numeric' }),
    timeZone: 'UTC',
  }).format(time);
}

function everyPoint(chart: ChartPoints<string, ChartPoint>) {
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
