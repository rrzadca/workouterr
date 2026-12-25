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

// What the points of a chart measure, and so its axes and texts: a change in % (`changeScale`), a distance
// (`distanceScale`) or an FTP (`ftpScale`).
export interface ChartScale<Point extends ChartPoint> {
  // How high the point is drawn.
  readonly height: (point: Point) => number;
  readonly axis: (chart: ChartPoints<string, Point>) => ValueAxis;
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
