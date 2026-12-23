import { type MeasureName, measureNames } from './measures-format';

// The five lines of the Measures chart (project scope, Body measures), in the order the rows list them. What tells one
// from another is here once, for the drawing and for the rows, which are the chart's legend: the colour's token (and
// its Tailwind class), and the marker, an SVG path in a 10 × 10 box, so colour is never the only difference.
export type ChartLineName = 'weight' | MeasureName;

export const chartLineNames: readonly ChartLineName[] = ['weight', ...measureNames];

export const chartLines: Record<ChartLineName, { token: string; colourClass: string; marker: string; width: number }> =
  {
    // A circle, on a thicker line.
    weight: {
      token: '--chart-weight',
      colourClass: 'text-chart-weight',
      marker: 'M0 5A5 5 0 1 1 10 5A5 5 0 1 1 0 5Z',
      width: 3.5,
    },
    // A square.
    chest: { token: '--chart-chest', colourClass: 'text-chart-chest', marker: 'M0.5 0.5H9.5V9.5H0.5Z', width: 1.75 },
    // A triangle.
    arm: { token: '--chart-arm', colourClass: 'text-chart-arm', marker: 'M5 0L10 9.5H0Z', width: 1.75 },
    // A diamond.
    waist: { token: '--chart-waist', colourClass: 'text-chart-waist', marker: 'M5 0L10 5L5 10L0 5Z', width: 1.75 },
    // A pin, pointing down.
    leg: {
      token: '--chart-leg',
      colourClass: 'text-chart-leg',
      marker: 'M5 10C4 7.5 1.5 6 1.5 3.5A3.5 3.5 0 0 1 8.5 3.5C8.5 6 6 7.5 5 10Z',
      width: 1.75,
    },
  };
