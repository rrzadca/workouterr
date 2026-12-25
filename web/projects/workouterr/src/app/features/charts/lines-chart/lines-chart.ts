import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { BarChart, type BarSeriesOption, LineChart, type LineSeriesOption } from 'echarts/charts';
import {
  GridComponent,
  type GridComponentOption,
  MarkLineComponent,
  type MarkLineComponentOption,
} from 'echarts/components';
import { type ComposeOption, type ECharts, init, use } from 'echarts/core';
import { SVGRenderer } from 'echarts/renderers';
import { ThemeService } from '../../../core/theme/theme';
import { dayMs } from '../../../core/utils/week';
import type { ChartLine, ChartPoint, ChartPoints, ChartScale, ChartTrend, PointSpan } from '../chart-line';
import { boxLeft, chartDates, dateAxis, formatAxisDate, nearestDate } from '../chart-format';
import { lineStrokes } from '../line-looks';

// Only the parts the chart uses, not the whole library: a fraction of its size, and nothing the production
// Content-Security-Policy blocks.
use([BarChart, LineChart, GridComponent, MarkLineComponent, SVGRenderer]);

type LinesOption = ComposeOption<BarSeriesOption | LineSeriesOption | GridComponentOption | MarkLineComponentOption>;

// Between two labels of the date axis: with months or years, the shortest one, or it would be named more than once.
const leastLabelStep: Readonly<Record<PointSpan, number>> = {
  day: dayMs,
  week: dayMs,
  month: 28 * dayMs,
  year: 365 * dayMs,
};
// Half of what a bar stands for, at its longest: the room the axis has at each end for the end bars.
const halfSpan: Readonly<Record<PointSpan, number>> = {
  day: 0.5 * dayMs,
  week: 3.5 * dayMs,
  month: 15.5 * dayMs,
  year: 183 * dayMs,
};
// Of the room between two points, and in pixels, so a single bar isn't as wide as the chart.
const barWidth = '60%';
const mostBarWidth = 40;
// How round the lines are, from 0 (straight) to 1. ECharts keeps each curve between the two points it joins, so it shows no
// value that wasn't measured. `smoothMonotone` isn't needed for that, and would make a steady rise look like stairs.
const smoothing = 0.5;

// The drawing of a chart of lines: the only file that imports ECharts, so `ChartCard` loads it in a `@defer` block,
// apart from the app. It draws what it is given and turns a tap or a hover into a date; the texts are the card's. Its
// content is the box at the marked date, which it only places, as it alone knows where a date is in pixels. Hidden from
// screen readers, which get the card's table.
@Component({
  host: {
    'aria-hidden': 'true',
    class: 'relative block h-full w-full',
    '(pointermove)': 'hoverAt($event)',
    '(pointerleave)': 'stopHovering($event)',
    '(pointerdown)': 'pressedWith = $event.pointerType',
    '(click)': 'pickDateAt($event)',
  },
  selector: 'app-lines-chart',
  templateUrl: './lines-chart.html',
})
export class LinesChart<Point extends ChartPoint> {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly themes = inject(ThemeService);

  // One for the component's life: made on the first render, updated with `setOption`.
  private drawing: ECharts | null = null;

  // What pressed the drawing, until the click that follows. The click's own type can't be trusted: after a finger's tap
  // WebKit can call it a mouse's.
  protected pressedWith: string | null = null;

  // ECharts empties its element, so the box is beside it, not in it.
  private readonly drawnLines = viewChild.required<ElementRef<HTMLElement>>('drawnLines');
  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');

  readonly chart = input.required<ChartPoints<string, Point>>();
  readonly scale = input.required<ChartScale<Point>>();
  // In the order they are drawn, a later one over the earlier.
  readonly lines = input.required<readonly ChartLine[]>();
  // Drawn over the lines; null for none.
  readonly trend = input<ChartTrend | null>(null);
  // The date the vertical line stands at; null for none.
  readonly markedDate = input.required<string | null>();
  readonly language = input.required<string>();
  // The date with a point nearest to a tap.
  readonly datePicked = output<string>();
  // The date with a point nearest to a mouse over the drawing; null once it leaves.
  readonly dateHovered = output<string | null>();

  private readonly dates = computed(() => chartDates(this.chart()));

  constructor() {
    // After rendering, when the element has its size and `ThemeService` has put a new theme on <html>: a plain effect
    // could still read the old theme's colours.
    afterRenderEffect(() => {
      this.themes.theme();
      this.drawing ??= init(this.drawnLines().nativeElement, null, { renderer: 'svg' });
      // A line that is gone goes; the others keep their drawing, so a change of theirs is animated.
      this.drawing.setOption(this.option(), { replaceMerge: ['series'] });
      this.placeBox();
    });

    const resizeObserver = new ResizeObserver(() => this.fitToElement());
    resizeObserver.observe(this.element);
    inject(DestroyRef).onDestroy(() => {
      resizeObserver.disconnect();
      this.drawing?.dispose();
    });
  }

  // Only a mouse (or a trackpad) hovers: a finger and a pen tap. The event tells which it is, not the device, as an iPad
  // can have a trackpad.
  protected hoverAt(move: PointerEvent) {
    if (move.pointerType === 'mouse') {
      this.dateHovered.emit(this.dateAt(move));
    }
  }

  protected stopHovering(leave: PointerEvent) {
    if (leave.pointerType === 'mouse') {
      this.dateHovered.emit(null);
    }
  }

  // A mouse's click does nothing, as hovering already shows the date.
  protected pickDateAt(click: MouseEvent) {
    const isTap = this.pressedWith !== 'mouse';
    this.pressedWith = null;
    const date = this.dateAt(click);
    if (isTap && date !== null) {
      this.datePicked.emit(date);
    }
  }

  // Anywhere on the chart, not only on a point, which is all ECharts' own events tell of.
  private dateAt(pointer: MouseEvent) {
    const x = pointer.clientX - this.element.getBoundingClientRect().left;
    const time = this.drawing?.convertFromPixel({ xAxisIndex: 0 }, x);
    return time === undefined ? null : nearestDate(this.dates(), Number(time));
  }

  // The observer also reports the first size, which the drawing already has: resizing to it would end the animation.
  private fitToElement() {
    const { clientWidth, clientHeight } = this.element;
    if (this.drawing && (this.drawing.getWidth() !== clientWidth || this.drawing.getHeight() !== clientHeight)) {
      this.drawing.resize();
      this.placeBox();
    }
  }

  private placeBox() {
    const markedDate = this.markedDate();
    const lineX = markedDate && this.drawing?.convertToPixel({ xAxisIndex: 0 }, Date.parse(markedDate));
    if (typeof lineX === 'number') {
      const box = this.box().nativeElement;
      box.style.left = `${boxLeft(lineX, box.offsetWidth, this.element.clientWidth)}px`;
    }
  }

  // Which dates the axis names. ECharts' own steps skip years that fit, and beside a single year name months, so with years
  // it is told every one, and `hideOverlap` drops those that don't fit. Else, with room for bars at the ends, the ends are
  // no point's date and stay without a label.
  private namedDates(dates: readonly string[], hasBars: boolean) {
    if (this.scale().pointSpan === 'year') {
      return { customValues: dates.map((date) => Date.parse(date)) };
    }
    return hasBars ? { showMinLabel: false, showMaxLabel: false } : {};
  }

  private option(): LinesOption {
    const chart = this.chart();
    const dates = this.dates();
    const language = this.language();
    const markedDate = this.markedDate();
    const scale = this.scale();
    const trend = this.trend();
    const { pointSpan } = scale;
    const hasBars = this.lines().some(({ isBars }) => isBars);
    const { min, max, isLong } = dateAxis(dates, hasBars ? halfSpan[pointSpan] : 0);
    const named = pointSpan === 'year' ? 'year' : isLong || pointSpan === 'month' ? 'month' : 'day';
    const styles = getComputedStyle(this.element);
    const colour = (token: string) => styles.getPropertyValue(token).trim();
    const axisLabel = { color: colour('--text-muted'), fontFamily: styles.fontFamily, fontSize: 13 };

    return {
      animation: !matchMedia('(prefers-reduced-motion: reduce)').matches,
      animationDuration: 500,
      // The dates are midnight UTC.
      useUTC: true,
      // The axes' labels stay inside, whatever their length.
      grid: { left: 4, right: 16, top: 12, bottom: 4, outerBoundsMode: 'same', outerBoundsContain: 'axisLabel' },
      xAxis: {
        type: 'time',
        min,
        max,
        // The room for the bars is `dateAxis`'s: ECharts would add its own to it.
        containShape: false,
        minInterval: leastLabelStep[pointSpan],
        axisLine: { onZero: false, lineStyle: { color: colour('--border-strong') } },
        axisTick: { show: false },
        axisLabel: {
          ...axisLabel,
          hideOverlap: true,
          ...this.namedDates(dates, hasBars),
          formatter: (time: number) => formatAxisDate(time, named, language),
        },
        splitLine: { show: false },
      },
      yAxis: {
        type: 'value',
        ...scale.axis(chart, trend ? [trend.from.height, trend.to.height] : []),
        axisLabel: { ...axisLabel, formatter: (height: number) => scale.formatAxisLabel(height, language) },
        splitLine: { lineStyle: { color: colour('--border-hairline') } },
      },
      // Every line each time, one without points too, so `setOption` empties a line that had some.
      series: [
        ...this.lines().map(({ id, token, marker, width, stroke, isBars }): BarSeriesOption | LineSeriesOption => {
          const drawn = {
            id,
            data: (chart[id] ?? []).map((point) => [Date.parse(point.date), scale.height(point)]),
            color: colour(token),
            silent: true,
          };
          if (isBars) {
            // Under every line, whose `z` is higher.
            return { ...drawn, type: 'bar', barWidth, barMaxWidth: mostBarWidth, z: 1 };
          }
          if (stroke) {
            const { dashes } = lineStrokes[stroke];
            return {
              ...drawn,
              type: 'line',
              smooth: smoothing,
              lineStyle: { width, type: dashes ? [...dashes] : 'solid' },
              // One point alone makes no line, so then it is a dot.
              showSymbol: dates.length === 1,
              symbol: 'circle',
              symbolSize: 9,
              clip: false,
            };
          }
          return {
            ...drawn,
            type: 'line',
            smooth: smoothing,
            lineStyle: { width },
            symbol: `path://${marker}`,
            // Smaller when a year of weeks stands side by side.
            symbolSize: dates.length > 30 ? 6 : 9,
            symbolKeepAspect: true,
            showAllSymbol: true,
            // The markers at the ends of the axis are whole.
            clip: false,
          };
        }),
        ...(trend ? [this.trendSeries(trend, colour(trend.look.token))] : []),
        {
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
            data: markedDate === null ? [] : [{ xAxis: Date.parse(markedDate) }],
          },
        },
      ],
    };
  }

  // After the lines, so over them. Cut at the edges of the axes, as a trend of km can go below 0; its other ends are
  // inside. Its dates are no `dates`: a tap doesn't find them.
  private trendSeries({ look, from, to }: ChartTrend, colour: string): LineSeriesOption {
    const { width, dashes } = lineStrokes[look.stroke ?? 'dashed'];
    return {
      id: 'trend',
      type: 'line',
      data: [from, to].map(({ date, height }) => [Date.parse(date), height]),
      color: colour,
      silent: true,
      smooth: false,
      lineStyle: { width, type: dashes ? [...dashes] : 'solid' },
      showSymbol: false,
      clip: true,
    };
  }
}
