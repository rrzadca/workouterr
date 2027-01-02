import { TestBed } from '@angular/core/testing';
import { getInstanceByDom } from 'echarts/core';
import { configurePageTests } from '../../../core/testing/page.testing';
import { ThemeService } from '../../../core/theme/theme';
import type { ValueAxis } from '../chart-line';
import { heartRateAxis, lineWithin, recordingLine } from '../recording-line';
import { RecordingLineChart } from './recording-line-chart';

const size = { width: 600, height: 192 };
const colours = { light: '#bd0b37', dark: '#d71908' };
const averageColours = { light: '#576269', dark: '#93a6ae' };

// jsdom has neither a layout nor a ResizeObserver.
class FakeResizeObserver {
  static latest: FakeResizeObserver | null = null;
  disconnected = false;
  constructor(readonly resized: () => void) {
    FakeResizeObserver.latest = this;
  }
  observe() {
    /* The test calls `resized` itself. */
  }
  disconnect() {
    this.disconnected = true;
  }
}

const point = (seconds: number, heartRate: number | null) => ({ seconds, heartRate });
// 0 to 50 min, every 10 s, without a pause.
const steady = [Array.from({ length: 301 }, (_, index) => point(index * 10, 120 + (index % 20)))];

// Task 124
describe('RecordingLineChart', () => {
  let style: HTMLStyleElement;

  beforeEach(() => {
    configurePageTests();
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => size.width);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => size.height);
    size.width = 600;
    style = document.createElement('style');
    style.textContent = (['light', 'dark'] as const)
      .map(
        (theme) =>
          `[data-theme='${theme}'] { --chart-red: ${colours[theme]}; --chart-total-trend: ${averageColours[theme]}; }`,
      )
      .join('\n');
    document.head.append(style);
  });

  afterEach(() => {
    style.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  // `valueAxis` is the heart rate's unless it is given; the line then ends at it, as its parent draws it.
  async function render(
    stretches = steady,
    reducedMotion = true,
    {
      valueAxis,
      sideLabels = ['180 bpm'],
      averageHeight = null,
    }: { valueAxis?: ValueAxis; sideLabels?: string[]; averageHeight?: number | null } = {},
  ) {
    window.matchMedia = vi.fn((query: string) => ({
      matches: reducedMotion && query.includes('prefers-reduced-motion'),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    const theme = TestBed.inject(ThemeService);
    const recorded = recordingLine(
      stretches.map((points) => ({ points })),
      ({ heartRate }) => heartRate,
    );
    const axis = valueAxis ?? heartRateAxis(recorded.moments.map(({ value }) => value));
    const line = lineWithin(recorded, axis.max);
    const fixture = TestBed.createComponent(RecordingLineChart);
    fixture.componentRef.setInput('line', line);
    fixture.componentRef.setInput('colourToken', '--chart-red');
    fixture.componentRef.setInput('valueAxis', axis);
    fixture.componentRef.setInput('averageHeight', averageHeight);
    fixture.componentRef.setInput('sideLabels', sideLabels);
    fixture.componentRef.setInput('formatValue', (value: number) => `${value} bpm`);
    fixture.componentRef.setInput('markedSeconds', null);
    const marks: (number | null)[] = [];
    fixture.componentInstance.markedSeconds.subscribe((seconds) => marks.push(seconds));
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const drawing = getInstanceByDom(element.querySelector<HTMLElement>('[data-testid="drawn-line"]')!)!;
    const paths = () => [...element.querySelectorAll('svg path')];
    return {
      fixture,
      theme,
      element,
      drawing,
      marks,
      paths,
      labels: () => [...element.querySelectorAll('svg text')].map((text) => text.textContent),
      // Where a moment is, in pixels.
      xOf: (seconds: number) => drawing.convertToPixel({ xAxisIndex: 0 }, seconds),
      // Where a value is, in pixels from the top.
      yOf: (value: number) => drawing.convertToPixel({ yAxisIndex: 0 }, value),
      // Every point of the line, in pixels.
      drawnPoints: () =>
        paths()
          .filter((path) => path.getAttribute('stroke') === colours.light && !path.hasAttribute('transform'))
          .flatMap((path) =>
            path
              .getAttribute('d')!
              .match(/-?\d+(\.\d+)?/g)!
              .map(Number),
          )
          .reduce<[number, number][]>((points, number, index, numbers) => {
            return index % 2 === 0 ? [...points, [number, numbers[index + 1]]] : points;
          }, []),
      // The unbroken pieces of the line, each as the x of its two ends. A value alone is no piece.
      pieces: (colour = colours.light) =>
        paths()
          .filter((path) => path.getAttribute('stroke') === colour && !path.hasAttribute('transform'))
          .flatMap((path) => path.getAttribute('d')!.split('M').slice(1))
          .map((piece) => piece.match(/-?\d+(\.\d+)?/g)!.map(Number))
          .filter((numbers) => new Set(numbers.filter((_, index) => index % 2 === 0)).size > 1)
          .map((numbers) => [numbers[0], numbers.at(-2)!]),
      // The dashed lines, each with its ends and its height in pixels.
      dashedLines: () =>
        paths()
          .filter((path) => (path.getAttribute('stroke-dasharray') ?? 'none') !== 'none')
          .map((path) => {
            const [startX, startY, endX, endY] = path
              .getAttribute('d')!
              .match(/-?\d+(\.\d+)?/g)!
              .map(Number);
            return { startX, startY, endX, endY, colour: path.getAttribute('stroke') };
          }),
      // A marker is moved to its place by a `transform`.
      dots: () =>
        paths()
          .filter((path) => path.hasAttribute('transform'))
          .map((path) =>
            Number(/(?:translate\(|matrix\((?:[^,\s]+[,\s]){4})(-?[\d.]+)/.exec(path.getAttribute('transform')!)![1]),
          ),
    };
  }

  // AC-6
  it('breaks the line at a pause and where values are missing, with a dot for a value alone', async () => {
    const { pieces, dots, xOf } = await render([
      [point(0, 100), point(10, 105), point(20, null), point(30, 110), point(40, null), point(50, 120), point(60, 121)],
      [point(100, 90), point(110, 95)],
    ]);

    const expected = [
      [0, 10],
      [50, 60],
      [100, 110],
    ];
    expect(pieces()).toHaveLength(expected.length);
    for (const [index, ends] of expected.entries()) {
      expect(pieces()[index][0]).toBeCloseTo(xOf(ends[0]), 0);
      expect(pieces()[index][1]).toBeCloseTo(xOf(ends[1]), 0);
    }
    expect(dots()).toHaveLength(1);
    expect(dots()[0]).toBeCloseTo(xOf(30), 0);
  });

  it('draws an unbroken recording as one line without markers', async () => {
    const { pieces, dots } = await render();

    expect(pieces()).toHaveLength(1);
    expect(dots()).toEqual([]);
  });

  // AC-7 and AC-8
  it('names round times along the bottom and the values at the side, each once', async () => {
    const { labels } = await render([[point(0, 92), point(3600, 171), point(7530, 130)]]);

    expect(labels().filter((label) => label!.includes(':'))).toEqual(['0:00', '0:30', '1:00', '1:30', '2:00']);
    expect(labels().filter((label) => label!.includes('bpm'))).toEqual(
      [80, 100, 120, 140, 160, 180].map((value) => `${value} bpm`),
    );
  });

  // Task 125, AC-7
  it('draws an inverse axis with its lowest value at the top, and what is past its end along the bottom', async () => {
    const pace = [[point(0, 300), point(60, 310), point(120, Infinity), point(180, Infinity), point(240, 290)]];
    const { yOf, xOf, drawnPoints, labels } = await render(pace, true, {
      valueAxis: { min: 270, max: 450, interval: 30, isInverse: true },
    });

    expect(yOf(270)).toBeLessThan(yOf(450));
    const lowestPlace = Math.max(...drawnPoints().map(([, y]) => y));
    expect(lowestPlace).toBeCloseTo(yOf(450), 0);
    const standing = drawnPoints().filter(([, y]) => Math.abs(y - yOf(450)) < 1);
    expect(standing[0][0]).toBeCloseTo(xOf(120), 0);
    expect(standing.at(-1)![0]).toBeCloseTo(xOf(180), 0);
    expect(labels().filter((label) => label!.includes('bpm'))).toHaveLength(7);
  });

  // Task 125, AC-8
  it('goes down to 0 and up again without a break, and breaks where the value is missing', async () => {
    const power = [
      [point(0, 180), point(10, 0), point(20, 0), point(30, 200), point(40, null), point(50, 190), point(60, 180)],
    ];
    const { pieces, xOf, yOf, drawnPoints } = await render(power, true, {
      valueAxis: { min: 0, max: 250, interval: 50 },
    });

    expect(pieces()).toHaveLength(2);
    expect(pieces()[0][1]).toBeCloseTo(xOf(30), 0);
    expect(pieces()[1][0]).toBeCloseTo(xOf(50), 0);
    expect(Math.max(...drawnPoints().map(([, y]) => y))).toBeCloseTo(yOf(0), 0);
  });

  // Task 125, AC-11: the side is as wide as the widest label of every chart beside it, not of this one.
  it('starts at the same place as the charts it shares its side labels with', async () => {
    const sideLabels = ['100 bpm', '5:00 min/km'];
    const wide = await render(steady, true, { sideLabels });
    const narrow = await render([[point(0, 1), point(3000, 2)]], true, {
      sideLabels,
      valueAxis: { min: 0, max: 5, interval: 1 },
    });
    const alone = await render(steady, true, { sideLabels: ['100 bpm'] });

    expect(narrow.xOf(0)).toBe(wide.xOf(0));
    expect(narrow.xOf(3000)).toBe(wide.xOf(3000));
    expect(alone.xOf(0)).toBeLessThan(wide.xOf(0));
  });

  // ECharts adds them by itself beside an axis of numbers; the other charts, over dates, have none.
  it('has no line and no marks at the side axis', async () => {
    const { drawing } = await render();

    expect(drawing.getOption()['yAxis']).toMatchObject([{ axisLine: { show: false }, axisTick: { show: false } }]);
  });

  // AC-16
  it('is hidden from screen readers', async () => {
    expect((await render()).element.getAttribute('aria-hidden')).toBe('true');
  });

  it("is drawn again in the new theme's colour", async () => {
    const { fixture, theme, pieces } = await render();
    expect(pieces(colours.light)).toHaveLength(1);

    theme.toggle();
    await fixture.whenStable();

    expect(pieces(colours.light)).toEqual([]);
    expect(pieces(colours.dark)).toHaveLength(1);
  });

  it('follows its size, and is gone with the component', async () => {
    const { fixture, drawing } = await render();
    size.width = 300;
    FakeResizeObserver.latest!.resized();
    expect(drawing.getWidth()).toBe(300);

    fixture.destroy();
    expect(FakeResizeObserver.latest!.disconnected).toBe(true);
    expect(drawing.isDisposed()).toBe(true);
  });

  it.each([true, false])('is animated unless motion is reduced (%s)', async (reducedMotion) => {
    const { drawing } = await render(steady, reducedMotion);

    expect(drawing.getOption()['animation']).toBe(!reducedMotion);
  });

  // Task 136
  describe('with an average', () => {
    const paceAxisShape: ValueAxis = { min: 270, max: 450, interval: 30, isInverse: true };
    const pace = [[point(0, 300), point(60, 310), point(120, 290)]];

    // AC-1
    it('draws a dashed grey line across at its height', async () => {
      const { dashedLines, xOf, yOf } = await render(steady, true, { averageHeight: 127 });

      expect(dashedLines()).toHaveLength(1);
      const [line] = dashedLines();
      expect(line.colour).toBe(averageColours.light);
      expect(line.startY).toBe(line.endY);
      // A line is drawn on whole or half pixels.
      expect(Math.abs(line.startY - yOf(127))).toBeLessThanOrEqual(1);
      expect(Math.abs(line.startX - xOf(0))).toBeLessThanOrEqual(1);
      expect(Math.abs(line.endX - xOf(3000))).toBeLessThanOrEqual(1);
    });

    // AC-2
    it('draws it with what is faster over it on an inverse axis', async () => {
      const { dashedLines, yOf } = await render(pace, true, { valueAxis: paceAxisShape, averageHeight: 330 });

      expect(dashedLines()).toHaveLength(1);
      const [{ startY }] = dashedLines();
      expect(Math.abs(startY - yOf(330))).toBeLessThanOrEqual(1);
      expect(yOf(300)).toBeLessThan(startY);
      expect(yOf(360)).toBeGreaterThan(startY);
    });

    // AC-3
    it.each([
      { averageHeight: 900, end: 450 },
      { averageHeight: 200, end: 270 },
    ])('draws $averageHeight along the end of the axis ($end)', async ({ averageHeight, end }) => {
      const { dashedLines, yOf } = await render(pace, true, { valueAxis: paceAxisShape, averageHeight });

      expect(dashedLines()).toHaveLength(1);
      expect(Math.abs(dashedLines()[0].startY - yOf(end))).toBeLessThanOrEqual(1);
    });

    // AC-4. A mark's line is solid.
    it('draws none without one, and takes it away and brings it back', async () => {
      const { fixture, dashedLines, pieces } = await render();
      fixture.componentRef.setInput('markedSeconds', 1000);
      await fixture.whenStable();
      expect(dashedLines()).toEqual([]);
      const drawn = pieces();

      fixture.componentRef.setInput('averageHeight', 127);
      await fixture.whenStable();
      expect(dashedLines()).toHaveLength(1);

      fixture.componentRef.setInput('averageHeight', null);
      await fixture.whenStable();
      expect(dashedLines()).toEqual([]);
      expect(pieces()).toEqual(drawn);
    });

    // AC-5
    it('keeps it under the mark as the mark comes, moves and goes', async () => {
      const { fixture, dashedLines, paths, xOf } = await render(steady, true, { averageHeight: 127 });
      const before = dashedLines();
      expect(before).toHaveLength(1);

      for (const seconds of [1000, 2000, null]) {
        fixture.componentRef.setInput('markedSeconds', seconds);
        await fixture.whenStable();
        expect(dashedLines()).toEqual(before);
        if (seconds !== null) {
          const places = paths().map((path) => (path.getAttribute('d')!.match(/-?\d+(\.\d+)?/g) ?? []).map(Number));
          const markPlace = places.findIndex(([x, , otherX]) => Math.abs(x - xOf(seconds)) <= 1 && x === otherX);
          const averagePlace = paths().findIndex((path) => path.getAttribute('stroke') === averageColours.light);
          const linePlace = paths().findIndex((path) => path.getAttribute('stroke') === colours.light);
          expect(markPlace).toBeGreaterThan(averagePlace);
          expect(averagePlace).toBeGreaterThan(linePlace);
        }
      }
    });

    // AC-5
    it("is drawn again in the new theme's grey", async () => {
      const { fixture, theme, dashedLines } = await render(steady, true, { averageHeight: 127 });

      theme.toggle();
      await fixture.whenStable();

      expect(dashedLines().map(({ colour }) => colour)).toEqual([averageColours.dark]);
    });
  });

  describe('with a pointer', () => {
    type Sent = Partial<Pick<PointerEventInit, 'pointerType' | 'pointerId' | 'isPrimary'>>;

    function pointerOn(element: HTMLElement, pointerType: string) {
      const send = (type: string, clientX: number, clientY = 90, sent: Sent = {}) =>
        element.dispatchEvent(
          new PointerEvent(type, {
            bubbles: type !== 'pointerleave',
            clientX,
            clientY,
            pointerType,
            pointerId: 1,
            isPrimary: true,
            ...sent,
          }),
        );
      return {
        send,
        press: (x: number) => send('pointerdown', x),
        move: (x: number, y?: number) => send('pointermove', x, y),
        // The click that follows is sent as a mouse's.
        lift(x: number) {
          send('pointerup', x);
          send('pointerleave', x);
          send('click', x, 90, { pointerType: 'mouse' });
        },
        tap(x: number) {
          this.press(x);
          this.lift(x);
        },
      };
    }

    // AC-9
    it.each([
      { place: 'at a moment', at: 20, marked: 20 },
      { place: 'in a pause, nearer its end', at: 80, marked: 100 },
      { place: 'where the value is missing', at: 31, marked: 20 },
    ])('marks the nearest moment with a value: $place', async ({ at, marked }) => {
      const { element, xOf, marks } = await render([
        [point(0, 100), point(20, 110), point(30, null), point(50, 120)],
        [point(100, 90), point(200, 95)],
      ]);

      pointerOn(element, 'touch').tap(xOf(at));
      pointerOn(element, 'mouse').send('pointermove', xOf(0));
      pointerOn(element, 'mouse').send('pointermove', xOf(at));

      expect(marks).toEqual([marked, 0, marked]);
    });

    // AC-9: the vertical line alone is sent to ECharts, not the line's points again.
    it('draws a vertical line at the mark, and nothing else again', async () => {
      const { fixture, element, drawing, xOf, paths } = await render();
      const before = paths().length;
      const draw = vi.spyOn(drawing, 'setOption');

      pointerOn(element, 'touch').tap(xOf(1500));
      await fixture.whenStable();

      expect(paths()).toHaveLength(before + 1);
      expect(draw).toHaveBeenCalledTimes(1);
      expect(draw.mock.calls[0][0]).toMatchObject({ series: [{ id: 'marked' }] });

      pointerOn(element, 'touch').tap(xOf(1500));
      await fixture.whenStable();
      expect(paths()).toHaveLength(before);
    });

    // Task 125, AC-9 and AC-10: marked on another chart.
    it('draws the mark where its own value is missing', async () => {
      const { fixture, paths, xOf } = await render([[point(0, 100), point(20, null), point(40, 110)]]);
      const before = paths().length;

      fixture.componentRef.setInput('markedSeconds', 20);
      await fixture.whenStable();

      expect(paths()).toHaveLength(before + 1);
      const ends = paths().map((path) => (path.getAttribute('d')!.match(/-?\d+(\.\d+)?/g) ?? []).map(Number));
      expect(ends.some(([x, , otherX]) => Math.abs(x - xOf(20)) <= 1 && x === otherX)).toBe(true);
    });

    // AC-10
    it('follows a mouse, and clears the mark when it leaves', async () => {
      const { element, xOf, marks } = await render();
      const mouse = pointerOn(element, 'mouse');

      mouse.move(xOf(1000));
      mouse.press(xOf(1000));
      mouse.send('pointerup', xOf(1000));
      mouse.move(xOf(2000));
      mouse.send('pointerleave', xOf(2000));

      expect(marks).toEqual([1000, 2000, null]);
    });

    describe.each(['touch', 'pen'])('a %s', (pointerType) => {
      // AC-10
      it('marks nothing until it lifts or slides, then follows sideways and stays', async () => {
        const { element, xOf, marks } = await render();
        const finger = pointerOn(element, pointerType);

        finger.press(xOf(1000));
        finger.move(xOf(1000) + 6);
        expect(marks).toEqual([]);

        finger.move(xOf(1500));
        finger.move(xOf(2000));
        finger.lift(xOf(2000));
        finger.move(xOf(500));
        expect(marks).toEqual([1500, 2000]);
      });

      // AC-10. A slide that ends on the mark it made is no tap on it.
      it.each([
        { distance: 11, clears: true },
        { distance: 13, clears: false },
      ])('taps $distance px from the mark: clears it $clears', async ({ distance, clears }) => {
        const { fixture, element, xOf, marks } = await render();
        const finger = pointerOn(element, pointerType);
        finger.press(xOf(1000));
        finger.move(xOf(1500));
        finger.lift(xOf(1500));
        await fixture.whenStable();
        expect(marks).toEqual([1500]);

        finger.tap(xOf(1500) + distance);

        expect(marks).toHaveLength(2);
        expect(marks[1] === null).toBe(clears);
      });

      // AC-10
      it.each([null, 1000])('puts the mark back (%s) when the browser takes it for a scroll', async (mark) => {
        const { fixture, element, xOf, marks } = await render();
        const finger = pointerOn(element, pointerType);
        fixture.componentRef.setInput('markedSeconds', mark);
        await fixture.whenStable();

        finger.press(xOf(2000));
        finger.move(xOf(2000), 60);
        finger.send('pointercancel', 0, 0);
        expect(marks).toEqual([]);

        finger.press(xOf(2000));
        finger.move(xOf(2500), 60);
        finger.send('pointercancel', 0, 0);
        expect(marks).toEqual([2500, mark]);
      });

      it('goes on when a second finger touches', async () => {
        const { element, xOf, marks } = await render();
        const finger = pointerOn(element, pointerType);
        const second = { pointerId: 2, isPrimary: false };

        finger.press(xOf(1000));
        finger.move(xOf(1500));
        finger.send('pointerdown', xOf(100), 90, second);
        finger.send('pointermove', xOf(200), 90, second);
        finger.send('pointerup', xOf(200), 90, second);
        finger.move(xOf(2000));
        finger.lift(xOf(2000));

        expect(marks).toEqual([1500, 2000]);
      });
    });

    it('ignores a pen that hovers', async () => {
      const { element, xOf, marks } = await render();

      pointerOn(element, 'pen').move(xOf(1000));
      pointerOn(element, 'pen').send('pointerleave', xOf(1000));

      expect(marks).toEqual([]);
    });
  });
});
