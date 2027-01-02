import { BarChart, type BarSeriesOption, LineChart, type LineSeriesOption } from 'echarts/charts';
import {
  GridComponent,
  type GridComponentOption,
  MarkLineComponent,
  type MarkLineComponentOption,
} from 'echarts/components';
import { type ComposeOption, type ECharts, format, init, use } from 'echarts/core';
import { SVGRenderer } from 'echarts/renderers';
import { barTrendLook, lineStrokes } from './line-looks';

// What the app's two drawings share (`LinesChart`, of dates, and `RecordingLineChart`, of an activity's time): the parts of
// ECharts, and the look of the grid, the axes and the vertical line. Only they may import it: each is in a `@defer` block,
// which keeps ECharts out of the first load.

// Only the parts the charts use, not the whole library: a fraction of its size, and nothing the production
// Content-Security-Policy blocks.
use([BarChart, LineChart, GridComponent, MarkLineComponent, SVGRenderer]);

export type DrawingOption = ComposeOption<
  BarSeriesOption | LineSeriesOption | GridComponentOption | MarkLineComponentOption
>;

export function startDrawing(element: HTMLElement): ECharts {
  return init(element, null, { renderer: 'svg' });
}

// The axes' labels stay inside, whatever their length.
export const drawingGrid = {
  left: 4,
  right: 16,
  top: 12,
  bottom: 4,
  outerBoundsMode: 'same',
  outerBoundsContain: 'axisLabel',
} as const satisfies GridComponentOption;

// The room between the drawing and its labels, in pixels.
const labelGap = 8;

// The same grid for drawings one under another: each leaves the room of the widest label of them all, where
// `drawingGrid` would start each where its own labels end. The labels along the bottom have a fixed room, as ECharts only
// makes room for what it was not told of.
export function alignedGrid(sideLabels: readonly string[], { axisLabel }: ReturnType<typeof drawingLook>) {
  const { fontSize, fontFamily } = axisLabel;
  const widths = sideLabels.map((label) => format.getTextRect(label, `${fontSize}px ${fontFamily}`).width);
  return {
    left: drawingGrid.left + Math.ceil(Math.max(0, ...widths)) + labelGap,
    right: 20,
    top: drawingGrid.top,
    bottom: drawingGrid.bottom + fontSize + labelGap,
    outerBoundsMode: 'none',
  } as const satisfies GridComponentOption;
}

export function drawingAnimation() {
  return { animation: !matchMedia('(prefers-reduced-motion: reduce)').matches, animationDuration: 500 };
}

// The colours and the font as they are at the element now: read again after a change of theme.
export function drawingLook(element: HTMLElement) {
  const styles = getComputedStyle(element);
  const colour = (token: string) => styles.getPropertyValue(token).trim();
  return {
    colour,
    axisLabel: { color: colour('--text-muted'), fontFamily: styles.fontFamily, fontSize: 13, margin: labelGap },
    // The axis along the bottom has a line and no marks; the one at the side has lines across the chart.
    bottomAxis: {
      axisLine: { onZero: false, lineStyle: { color: colour('--border-strong') } },
      axisTick: { show: false },
      splitLine: { show: false },
    },
    // Said outright: beside an axis of numbers, not of dates, ECharts would add both.
    sideAxis: {
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: colour('--border-hairline') } },
    },
  };
}

// The vertical line at a place of the bottom axis; null for none.
export function markedSeries(place: number | null, { colour }: ReturnType<typeof drawingLook>): LineSeriesOption {
  return {
    id: 'marked',
    type: 'line',
    data: [],
    silent: true,
    clip: false,
    markLine: {
      animation: false,
      symbol: 'none',
      label: { show: false },
      lineStyle: { color: colour('--text-muted'), type: 'solid', width: 1 },
      data: place === null ? [] : [{ xAxis: place }],
    },
  };
}

// The dashed line across at a height of the side axis, which must be on it; null for none. In the grey of a trend over bars,
// which can be seen over a line that jumps around its average.
export function averageSeries(height: number | null, { colour }: ReturnType<typeof drawingLook>): LineSeriesOption {
  const { width, dashes } = lineStrokes.dashed;
  return {
    id: 'average',
    type: 'line',
    data: [],
    silent: true,
    clip: false,
    markLine: {
      animation: false,
      symbol: 'none',
      label: { show: false },
      lineStyle: { color: colour(barTrendLook.token), type: [...dashes!], width },
      data: height === null ? [] : [{ yAxis: height }],
    },
  };
}

// Redraws for the element's new size, and tells whether it had one. A `ResizeObserver` also reports the first size, which
// the drawing already has: resizing to it would end the animation.
export function fitDrawing(drawing: ECharts | null, { clientWidth, clientHeight }: HTMLElement) {
  if (!drawing || (drawing.getWidth() === clientWidth && drawing.getHeight() === clientHeight)) {
    return false;
  }
  drawing.resize();
  return true;
}
