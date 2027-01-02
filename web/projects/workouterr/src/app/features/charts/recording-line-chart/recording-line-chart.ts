import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  model,
  untracked,
  viewChild,
} from '@angular/core';
import type { ECharts } from 'echarts/core';
import { ThemeService } from '../../../core/theme/theme';
import {
  alignedGrid,
  averageSeries,
  type DrawingOption,
  drawingAnimation,
  drawingLook,
  fitDrawing,
  markedSeries,
  startDrawing,
} from '../chart-drawing';
import type { ValueAxis } from '../chart-line';
import { formatAxisTime, heightWithin, nearestMoment, type RecordingLine, timeAxis } from '../recording-line';

// All in pixels.
const lineWidth = 2;
const loneDotSize = 5;
// How far sideways a finger goes before it is sliding, not tapping.
const slideStart = 6;
// How near the mark a tap takes it away: up to 1,000 moments stand side by side, so no finger finds the same one twice.
const markReach = 12;

// A finger or a pen on the drawing.
interface Press {
  readonly pointerId: number;
  readonly x: number;
  // The mark before it, to put back when the browser takes the finger for a scroll.
  readonly markBefore: number | null;
  readonly isSliding: boolean;
}

// The drawing of one value of an activity's recording over its time, with a vertical line at the marked moment and, when
// it is given one, a dashed line across at the average. Loaded in a
// `@defer` block, as it imports ECharts. It knows pixels and pointers, not what the value is: the texts, the reading too,
// are its parent's, which shares the mark. Hidden from screen readers.
// A mouse marks by hovering. A finger or a pen marks by a tap, or by sliding sideways; up and down stay the browser's
// (`touch-action`), to scroll what the drawing is in. It listens to pointer events alone, as WebKit can call the click
// after a tap a mouse's.
@Component({
  host: {
    'aria-hidden': 'true',
    class: 'block h-full w-full touch-pan-y select-none',
    '(pointerdown)': 'press($event)',
    '(pointermove)': 'move($event)',
    '(pointerup)': 'lift($event)',
    '(pointercancel)': 'cancel($event)',
    '(pointerleave)': 'leave($event)',
  },
  selector: 'app-recording-line-chart',
  templateUrl: './recording-line-chart.html',
})
export class RecordingLineChart {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly themes = inject(ThemeService);

  // One for the component's life: made on the first render, updated with `setOption`.
  private drawing: ECharts | null = null;
  // The mark the drawing has now.
  private drawnMark: number | null = null;
  private pressed: Press | null = null;

  private readonly drawnLine = viewChild.required<ElementRef<HTMLElement>>('drawnLine');

  readonly line = input.required<RecordingLine>();
  // The line's colour, one of the charts' (`line-looks.ts`).
  readonly colourToken = input.required<string>();
  readonly valueAxis = input.required<ValueAxis>();
  // The height of the dashed line across, in the line's unit; null for none. Past the axis's end it is drawn along that end.
  readonly averageHeight = input<number | null>(null);
  // A label of the axis at the side, in the language on screen.
  readonly formatValue = input.required<(value: number) => string>();
  // The labels at the side of every chart drawn with this one, its own too: all leave the room of the widest, so a moment is
  // at the same place in each.
  readonly sideLabels = input.required<readonly string[]>();
  // The moment the vertical line stands at; null for none. One marked on another chart may have no value here.
  readonly markedSeconds = model.required<number | null>();

  private readonly timeAxis = computed(() => timeAxis(this.line().lastSeconds));

  constructor() {
    // After rendering, when the element has its size and `ThemeService` has put a new theme on <html>.
    afterRenderEffect(() => {
      this.themes.theme();
      this.drawing ??= startDrawing(this.drawnLine().nativeElement);
      this.drawnMark = untracked(this.markedSeconds);
      this.drawing.setOption(this.option(this.drawnMark));
    });
    // The mark alone when only it changes: it follows a finger, and the line can have a thousand points.
    afterRenderEffect(() => {
      const mark = this.markedSeconds();
      if (mark !== this.drawnMark) {
        this.drawnMark = mark;
        this.drawing?.setOption({ series: [markedSeries(mark, drawingLook(this.element))] });
      }
    });

    const resizeObserver = new ResizeObserver(() => fitDrawing(this.drawing, this.element));
    resizeObserver.observe(this.element);
    inject(DestroyRef).onDestroy(() => {
      resizeObserver.disconnect();
      this.drawing?.dispose();
    });
  }

  // Draws nothing yet, so a scroll that starts here doesn't flash a mark. A second finger isn't the primary one.
  protected press({ pointerType, pointerId, isPrimary, clientX }: PointerEvent) {
    if (pointerType !== 'mouse' && isPrimary) {
      this.pressed = { pointerId, x: clientX, markBefore: this.markedSeconds(), isSliding: false };
    }
  }

  protected move(event: PointerEvent) {
    if (event.pointerType === 'mouse') {
      this.markNearest(event);
      return;
    }
    const pressed = this.pressOf(event);
    if (pressed && (pressed.isSliding || Math.abs(event.clientX - pressed.x) > slideStart)) {
      this.pressed = { ...pressed, isSliding: true };
      this.markNearest(event);
    }
  }

  protected lift(event: PointerEvent) {
    const pressed = this.pressOf(event);
    if (!pressed) {
      return;
    }
    this.pressed = null;
    if (pressed.isSliding) {
      return;
    }
    if (this.isOnMark(event)) {
      this.markedSeconds.set(null);
    } else {
      this.markNearest(event);
    }
  }

  // The browser took the finger, for a scroll.
  protected cancel(event: PointerEvent) {
    const pressed = this.pressOf(event);
    if (pressed) {
      this.pressed = null;
      this.markedSeconds.set(pressed.markBefore);
    }
  }

  // A finger leaves too, when it lifts, and its mark stays.
  protected leave({ pointerType }: PointerEvent) {
    if (pointerType === 'mouse') {
      this.markedSeconds.set(null);
    }
  }

  private pressOf({ pointerId }: PointerEvent) {
    return this.pressed?.pointerId === pointerId ? this.pressed : null;
  }

  private markNearest(event: PointerEvent) {
    const seconds = this.drawing?.convertFromPixel({ xAxisIndex: 0 }, this.placeOf(event));
    const moment = seconds === undefined ? null : nearestMoment(this.line().moments, Number(seconds));
    if (moment) {
      this.markedSeconds.set(moment.seconds);
    }
  }

  private isOnMark(event: PointerEvent) {
    const mark = this.markedSeconds();
    const markX = mark === null ? undefined : this.drawing?.convertToPixel({ xAxisIndex: 0 }, mark);
    return markX !== undefined && Math.abs(Number(markX) - this.placeOf(event)) <= markReach;
  }

  // In pixels from the drawing's left edge.
  private placeOf({ clientX }: PointerEvent) {
    return clientX - this.element.getBoundingClientRect().left;
  }

  private option(mark: number | null): DrawingOption {
    const { rows, loneRows } = this.line();
    const { max, labelled } = this.timeAxis();
    const look = drawingLook(this.element);
    const formatValue = this.formatValue();
    const valueAxis = this.valueAxis();
    const { min: lowest, max: highest, interval, isInverse = false } = valueAxis;
    const average = this.averageHeight();

    return {
      ...drawingAnimation(),
      grid: alignedGrid(this.sideLabels(), look),
      xAxis: {
        ...look.bottomAxis,
        type: 'value',
        min: 0,
        max,
        axisLabel: {
          ...look.axisLabel,
          customValues: [...labelled],
          hideOverlap: true,
          formatter: formatAxisTime,
        },
      },
      yAxis: {
        ...look.sideAxis,
        type: 'value',
        min: lowest,
        max: highest,
        interval,
        inverse: isInverse,
        axisLabel: { ...look.axisLabel, formatter: formatValue },
      },
      series: [
        {
          id: 'line',
          type: 'line',
          data: rows.map((row) => [...row]),
          color: look.colour(this.colourToken()),
          silent: true,
          // Straight, unlike the other charts' curves: with a point for nearly every pixel a curve can't be seen.
          smooth: false,
          connectNulls: false,
          lineStyle: { width: lineWidth },
          // Without markers ECharts would leave out a value alone between two gaps, so those have one.
          showSymbol: true,
          showAllSymbol: true,
          symbol: (_value: unknown, { dataIndex }: { dataIndex: number }) =>
            loneRows.has(dataIndex) ? 'circle' : 'none',
          symbolSize: loneDotSize,
          clip: false,
        },
        // Before the mark, which is drawn over it.
        averageSeries(average === null ? null : heightWithin(average, valueAxis), look),
        markedSeries(mark, look),
      ],
    };
  }
}
