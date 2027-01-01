import type { LineLook } from './line-looks';

// What every chart of lines is made of, whichever page it is on. Dates are the API's (`2026-12-19`).

// A point as the API gives it; a page's own points hold their values too.
export interface ChartPoint {
  readonly date: string;
}

// Each line's points, oldest first, by the line's ID.
export type ChartPoints<Id extends string, Point extends ChartPoint> = Readonly<Record<Id, readonly Point[]>>;

// What a point stands for: its own day, or the whole calendar week, month or year dated on its first day.
export type PointSpan = 'day' | 'week' | 'month' | 'year';

// What the points of a chart measure, and so its axes and texts: a weight (`weightScale`), body measures
// (`measuresScale`), a volume (`volumeScale`), a session's weight lifted (`weightLiftedScale`), a distance (`distanceScale`), an FTP (`ftpScale`) or a training load
// (`loadScale`).
export interface ChartScale<Point extends ChartPoint> {
  // How high the point is drawn.
  readonly height: (point: Point) => number;
  // With room for the ends of a trend too, which can be above or below every point.
  readonly axis: (chart: ChartPoints<string, Point>, trendHeights?: readonly number[]) => ValueAxis;
  readonly formatAxisLabel: (height: number, language: string) => string;
  // The point's change as the box and the table write it; null for a chart without one, which then has no such column.
  readonly formatChange: ((point: Point, language: string) => string) | null;
  // Decides what the date axis names, each once, and the room it has at its ends for whole bars.
  readonly pointSpan: PointSpan;
}

// The ends of the axis of the values, and the step between its labels.
export interface ValueAxis {
  readonly min: number;
  readonly max: number;
  readonly interval: number;
  // The lowest value is at the top: for a pace, where less is faster.
  readonly isInverse?: boolean;
}

// How a line is drawn and named. A page lists its lines in the order of the legend.
export interface ChartLine<Id extends string = string> extends LineLook {
  // Tells the lines of a chart apart: an exercise's ID, or a body measure's name.
  readonly id: Id;
  readonly label: string;
  // Of the line, in pixels. With a `stroke`, that stroke's.
  readonly width: number;
  // Drawn as bars behind the lines, one a point: the total of them all.
  readonly isBars?: boolean;
}

// The straight line through a chart's points that shows which way they go, worked out by the API. Not one of the chart's
// lines: those are in the box, in the table and among the dates a tap finds, and are curves.
export interface ChartTrend {
  // Tells it from the others of its chart, where there can be several: its line's ID.
  readonly id?: string;
  readonly label: string;
  // With a `stroke`.
  readonly look: LineLook;
  readonly from: TrendEnd;
  readonly to: TrendEnd;
  // What screen readers get in place of the line.
  readonly sentence: string;
}

// What a chart takes: nearly every one has a single trend, or none now. `trendsOf` makes a list of it.
export type ChartTrends = ChartTrend | readonly ChartTrend[] | null;

export interface TrendEnd {
  readonly date: string;
  // On the chart's scale, so not always what `sentence` says.
  readonly height: number;
}
