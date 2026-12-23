import { type LineLook, lineLooks } from '../charts/line-looks';
import { type MeasureName, measureNames } from './measures-format';

// The five lines of the Measures chart (project scope, Body measures), in the order the legend lists them, and how each
// looks.
export type ChartLineName = 'weight' | MeasureName;

export const chartLineNames: readonly ChartLineName[] = ['weight', ...measureNames];

export const chartLines: Record<ChartLineName, LineLook & { readonly width: number }> = {
  weight: { ...lineLooks.circle, width: 3.5 },
  chest: { ...lineLooks.square, width: 1.75 },
  arm: { ...lineLooks.triangle, width: 1.75 },
  waist: { ...lineLooks.diamond, width: 1.75 },
  leg: { ...lineLooks.pin, width: 1.75 },
};
