import type { LineLook } from './line-looks';

// What every chart of lines is made of, whichever page it is on. Dates are the API's (`2026-12-19`).

// A point as the API gives it; a page's own points hold their values too.
export interface ChartPoint {
  readonly date: string;
}

// Each line's points, oldest first, by the line's ID.
export type ChartPoints<Id extends string, Point extends ChartPoint> = Readonly<Record<Id, readonly Point[]>>;

// What the points of a chart measure, and so its axes and texts: a change in % (`changeScale`), a distance
// (`distanceScale`) or an FTP (`ftpScale`).
export interface ChartScale<Point extends ChartPoint> {
  // How high the point is drawn.
  readonly height: (point: Point) => number;
  readonly axis: (chart: ChartPoints<string, Point>) => ValueAxis;
  readonly formatAxisLabel: (height: number, language: string) => string;
  // The point's change as the box and the table write it; null for a chart without one, which then has no such column.
  readonly formatChange: ((point: Point, language: string) => string) | null;
  // A point stands for a calendar month and is dated on its 1st, so the date axis names months only, each once.
  readonly isMonthly: boolean;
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
  // Of the line, in pixels.
  readonly width: number;
  // Drawn as bars behind the lines, one a point: the total of them all.
  readonly isBars?: boolean;
}
