import { TestBed } from '@angular/core/testing';
import { getInstanceByDom } from 'echarts/core';
import { configurePageTests } from '../../../core/testing/page.testing';
import { ThemeService } from '../../../core/theme/theme';
import { heartRateAxis, recordingLine } from '../recording-line';
import { RecordingLineChart } from './recording-line-chart';

const size = { width: 600, height: 192 };
const colours = { light: '#bd0b37', dark: '#d71908' };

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
    style.textContent = Object.entries(colours)
      .map(([theme, colour]) => `[data-theme='${theme}'] { --chart-red: ${colour}; }`)
      .join('\n');
    document.head.append(style);
  });

  afterEach(() => {
    style.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  async function render(stretches = steady, reducedMotion = true) {
    window.matchMedia = vi.fn((query: string) => ({
      matches: reducedMotion && query.includes('prefers-reduced-motion'),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    const theme = TestBed.inject(ThemeService);
    const line = recordingLine(
      stretches.map((points) => ({ points })),
      ({ heartRate }) => heartRate,
    );
    const fixture = TestBed.createComponent(RecordingLineChart);
    fixture.componentRef.setInput('line', line);
    fixture.componentRef.setInput('colourToken', '--chart-red');
    fixture.componentRef.setInput('valueAxis', heartRateAxis(line.moments.map(({ value }) => value)));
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
      // The unbroken pieces of the line, each as the x of its two ends. A value alone is no piece.
      pieces: (colour = colours.light) =>
        paths()
          .filter((path) => path.getAttribute('stroke') === colour && !path.hasAttribute('transform'))
          .flatMap((path) => path.getAttribute('d')!.split('M').slice(1))
          .map((piece) => piece.match(/-?\d+(\.\d+)?/g)!.map(Number))
          .filter((numbers) => new Set(numbers.filter((_, index) => index % 2 === 0)).size > 1)
          .map((numbers) => [numbers[0], numbers.at(-2)!]),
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
