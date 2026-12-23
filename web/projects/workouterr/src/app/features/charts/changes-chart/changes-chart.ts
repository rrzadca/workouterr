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
import { LineChart, type LineSeriesOption } from 'echarts/charts';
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
import type { ChartLine, ChartPoint, ChartPoints } from '../chart-line';
import {
  boxLeft,
  changeAxis,
  chartDates,
  dateAxis,
  formatAxisChange,
  formatAxisDate,
  nearestDate,
} from '../changes-format';

// Only the parts the chart uses, not the whole library: a fraction of its size, and nothing the production
// Content-Security-Policy blocks.
use([LineChart, GridComponent, MarkLineComponent, SVGRenderer]);

type ChangesOption = ComposeOption<LineSeriesOption | GridComponentOption | MarkLineComponentOption>;

// The drawing of a chart of changes: the only file that imports ECharts, so `ChartCard` loads it in a `@defer` block,
// apart from the app. It draws what it is given and turns a tap into a date; the texts are the card's. Its content is
// the box at the marked date, which it only places, as it alone knows where a date is in pixels. Hidden from screen
// readers, which get the card's table.
@Component({
  host: { 'aria-hidden': 'true', class: 'relative block h-full w-full', '(click)': 'pickDateAt($event)' },
  selector: 'app-changes-chart',
  templateUrl: './changes-chart.html',
})
export class ChangesChart {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly themes = inject(ThemeService);

  // One for the component's life: made on the first render, updated with `setOption`.
  private drawing: ECharts | null = null;

  // ECharts empties its element, so the box is beside it, not in it.
  private readonly drawnLines = viewChild.required<ElementRef<HTMLElement>>('drawnLines');
  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');

  readonly chart = input.required<ChartPoints<string, ChartPoint>>();
  // In the order they are drawn, a later one over the earlier.
  readonly lines = input.required<readonly ChartLine[]>();
  // The date the vertical line stands at; null for none.
  readonly markedDate = input.required<string | null>();
  readonly language = input.required<string>();
  // The date with a point nearest to a tap.
  readonly datePicked = output<string>();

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

  // Anywhere on the chart, not only on a point, which is all ECharts' own click events tell of.
  protected pickDateAt(tap: MouseEvent) {
    const x = tap.clientX - this.element.getBoundingClientRect().left;
    const time = this.drawing?.convertFromPixel({ xAxisIndex: 0 }, x);
    const date = time === undefined ? null : nearestDate(this.dates(), Number(time));
    if (date !== null) {
      this.datePicked.emit(date);
    }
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

  private option(): ChangesOption {
    const chart = this.chart();
    const dates = this.dates();
    const language = this.language();
    const markedDate = this.markedDate();
    const changes = changeAxis(chart);
    const { min, max, isLong } = dateAxis(dates);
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
        minInterval: dayMs,
        axisLine: { onZero: false, lineStyle: { color: colour('--border-strong') } },
        axisTick: { show: false },
        axisLabel: {
          ...axisLabel,
          hideOverlap: true,
          formatter: (time: number) => formatAxisDate(time, isLong, language),
        },
        splitLine: { show: false },
      },
      yAxis: {
        type: 'value',
        ...changes,
        axisLabel: { ...axisLabel, formatter: (change: number) => formatAxisChange(change, language) },
        splitLine: { lineStyle: { color: colour('--border-hairline') } },
      },
      // Every line each time, one without points too, so `setOption` empties a line that had some.
      series: [
        ...this.lines().map(({ name, token, marker, width }): LineSeriesOption => ({
          id: name,
          type: 'line',
          data: (chart[name] ?? []).map(({ date, changePercent }) => [Date.parse(date), changePercent]),
          color: colour(token),
          lineStyle: { width },
          symbol: `path://${marker}`,
          // Smaller when a year of weeks stands side by side.
          symbolSize: dates.length > 30 ? 6 : 9,
          symbolKeepAspect: true,
          showAllSymbol: true,
          // The markers at the ends of the axis are whole.
          clip: false,
          silent: true,
        })),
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
}
