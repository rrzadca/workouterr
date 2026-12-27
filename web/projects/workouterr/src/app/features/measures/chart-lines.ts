import type { ChartLine } from '../charts/chart-line';
import { inColour, lineColours, type LineLook, lineLooks } from '../charts/line-looks';
import type { MeasureName } from './measures-format';

// How the lines of the weight's chart and the measures' look (project scope, Body measures).
type LineStyle = LineLook & Pick<ChartLine, 'width'>;

export const weightLine: LineStyle = { ...lineLooks.circle, width: 3.5 };

export const measureLines: Record<MeasureName, LineStyle> = {
  chest: { ...lineLooks.square, width: 1.75 },
  arm: { ...lineLooks.triangle, width: 1.75 },
  waist: { ...inColour(lineLooks.diamond, lineColours.orange), width: 1.75 },
  leg: { ...lineLooks.pin, width: 1.75 },
};
