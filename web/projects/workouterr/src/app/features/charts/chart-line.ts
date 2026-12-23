import type { LineLook } from './line-looks';

// What every chart of lines is made of, whichever page it is on. Dates are the API's (`2026-12-19`).

// A point as the API gives it; a page's own points hold their real value too.
export interface ChartPoint {
  readonly date: string;
  readonly changePercent: number;
}

// Each line's points, oldest first, by the line's name (an exercise's is its ID).
export type ChartPoints<Name extends string, Point extends ChartPoint> = Readonly<Record<Name, readonly Point[]>>;

// How a line is drawn and named. A page lists its lines in the order of the legend.
export interface ChartLine<Name extends string = string> extends LineLook {
  readonly name: Name;
  readonly label: string;
  // In pixels.
  readonly width: number;
}
