import { Component, signal } from '@angular/core';
import { DeferBlockBehavior, DeferBlockState, TestBed } from '@angular/core/testing';
import type { BodyChartPointResponse } from '@workouterr/api-client';
import { getInstanceByDom } from 'echarts/core';
import { ThemeService } from '../../../core/theme/theme';
import { configurePageTests } from '../../../core/testing/page.testing';
import type { ChartLine, ChartPoint, ChartPoints, ChartTrend, ChartTrends, PointSpan } from '../chart-line';
import { ChartCard } from '../chart-card/chart-card';
import { distanceScale, ftpScale, loadScale, measuresScale } from '../chart-format';
import { barLook, barTrendLook, lineLooks, lineStrokes, trendLook } from '../line-looks';
import { LinesChart } from './lines-chart';

const point = (date: string, value: number, changePercent: number) => ({ date, value, changePercent });
const distance = (date: string, kilometers: number) => ({ date, kilometers });
const ftpResult = (date: string, wattsPerKilogram: number) => ({ date, wattsPerKilogram });
const chart: ChartPoints<string, BodyChartPointResponse> = {
  weight: [point('2026-12-05', 83, 0), point('2026-12-12', 82.4, -0.7), point('2026-12-19', 81.6, -1.7)],
  chest: [],
  arm: [point('2026-12-05', 35, 0), point('2026-12-12', 36, 2.9)],
  waist: [point('2026-12-12', 86.5, 0)],
  leg: [],
};
const lines: ChartLine[] = [
  { id: 'weight', label: 'weight', width: 3.5, ...lineLooks.circle },
  { id: 'chest', label: 'chest', width: 1.75, ...lineLooks.square },
  { id: 'arm', label: 'arm', width: 1.75, ...lineLooks.triangle },
  { id: 'waist', label: 'waist', width: 1.75, ...lineLooks.diamond },
  { id: 'leg', label: 'leg', width: 1.75, ...lineLooks.pin },
];
const size = { width: 600, height: 256 };

// The only spec that runs ECharts. jsdom has neither a layout nor a ResizeObserver.
class FakeResizeObserver {
  static readonly all: FakeResizeObserver[] = [];
  disconnected = false;
  constructor(readonly resized: () => void) {
    FakeResizeObserver.all.push(this);
  }
  observe() {
    /* The test calls `resized` itself. */
  }
  disconnect() {
    this.disconnected = true;
  }
}

// Gives the drawing a box, as `ChartCard` does.
@Component({
  imports: [LinesChart],
  template: `<app-lines-chart [chart]="chart" [scale]="scale" [lines]="lines" [markedDate]="markedDate()" language="en"
    ><p>Box</p></app-lines-chart
  >`,
})
class BoxHost {
  readonly chart = chart;
  readonly scale = measuresScale;
  readonly lines = lines;
  readonly markedDate = signal<string | null>('2026-12-05');
}

describe('LinesChart', () => {
  const colours = {
    light: { circle: '#b8325f', triangle: '#2098db', diamond: '#5ea529' },
    dark: { circle: '#d24d75', triangle: '#20a7ba', diamond: '#20b339' },
  };
  let style: HTMLStyleElement;

  beforeEach(() => {
    configurePageTests();
    FakeResizeObserver.all.length = 0;
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => size.width);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => size.height);
    size.width = 600;
    style = document.createElement('style');
    style.textContent = Object.entries(colours)
      .map(
        ([theme, tokens]) =>
          `[data-theme='${theme}'] { ${Object.entries(tokens)
            .map(([name, colour]) => `--chart-${name}: ${colour};`)
            .join(' ')} }`,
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

  function setReducedMotion(reduced: boolean) {
    window.matchMedia = vi.fn((query: string) => ({
      matches: reduced && query.includes('prefers-reduced-motion'),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
  }

  async function render(
    reducedMotion = true,
    drawn: {
      chart: ChartPoints<string, ChartPoint>;
      scale: unknown;
      lines?: readonly ChartLine[];
      trend?: ChartTrends;
    } = {
      chart,
      scale: measuresScale,
    },
  ) {
    setReducedMotion(reducedMotion);
    // As the app does: the service puts the theme on <html>.
    const theme = TestBed.inject(ThemeService);
    const fixture = TestBed.createComponent(LinesChart);
    fixture.componentRef.setInput('chart', drawn.chart);
    fixture.componentRef.setInput('scale', drawn.scale);
    fixture.componentRef.setInput('lines', drawn.lines ?? lines);
    fixture.componentRef.setInput('trend', drawn.trend ?? null);
    fixture.componentRef.setInput('markedDate', null);
    fixture.componentRef.setInput('language', 'en');
    const picked: string[] = [];
    fixture.componentInstance.datePicked.subscribe((date) => picked.push(date));
    const hovered: (string | null)[] = [];
    fixture.componentInstance.dateHovered.subscribe((date) => hovered.push(date));
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const svg = () => element.querySelector('svg')!;
    return {
      fixture,
      theme,
      element,
      picked,
      hovered,
      svg,
      strokes: () => new Set([...svg().querySelectorAll('path')].map((path) => path.getAttribute('stroke'))),
      labels: () => [...svg().querySelectorAll('text')].map((text) => text.textContent),
    };
  }

  // Task 72, AC-15 and AC-21
  it('draws a line for each value with points, hidden from screen readers', async () => {
    const { element, strokes, labels } = await render();

    expect(element.getAttribute('aria-hidden')).toBe('true');
    for (const colour of Object.values(colours.light)) {
      expect(strokes()).toContain(colour);
    }
    expect(labels()).toEqual(expect.arrayContaining(['30 cm', '60 cm', '90 cm']));
    expect(labels().some((label) => /^Dec \d+$/.test(label!))).toBe(true);
  });

  it('writes the axes in the language on screen', async () => {
    const { fixture, labels } = await render();

    fixture.componentRef.setInput('language', 'pl');
    await fixture.whenStable();

    expect(labels().some((label) => /^\d+ gru$/.test(label!))).toBe(true);
    expect(labels().some((label) => /Dec/.test(label!))).toBe(false);
  });

  // Task 75, AC-15
  it('draws distances on an axis in km from 0', async () => {
    const { labels } = await render(true, {
      chart: {
        weight: [distance('2026-12-07', 0), distance('2026-12-14', 64)],
      },
      scale: distanceScale('week'),
    });

    expect(labels()).toEqual(expect.arrayContaining(['0 km', '20 km', '80 km']));
    expect(labels().some((label) => label!.includes('%'))).toBe(false);
  });

  // Task 85, AC-2 and AC-3: ECharts adds up the steps of 0.1 itself.
  it('draws the FTP on an axis in W/kg, with each step named once', async () => {
    const { labels } = await render(true, {
      chart: {
        weight: [ftpResult('2026-03-07', 2.84), ftpResult('2026-09-12', 3.31)],
      },
      scale: ftpScale,
    });

    expect(labels().filter((label) => label!.includes('W'))).toEqual(
      ['2.8', '2.9', '3.0', '3.1', '3.2', '3.3', '3.4'].map((value) => `${value} W/kg`),
    );
  });

  // Task 75, AC-15
  it.each([
    { dates: ['2026-11-01', '2026-12-01'], months: ['Nov 2026', 'Dec 2026'] },
    { dates: ['2026-12-01'], months: ['Dec 2026'] },
  ])('names each of the months $dates once', async ({ dates, months }) => {
    const { labels } = await render(true, {
      chart: { weight: dates.map((date) => distance(date, 50)) },
      scale: distanceScale('month'),
    });

    expect(labels().filter((label) => /\d{4}$/.test(label!))).toEqual(months);
  });

  // Task 86
  describe('smoothing', () => {
    type Place = readonly [x: number, y: number];
    // Uneven dates, steep changes, a rise in steps and weeks of 0.
    const uneven = [
      distance('2026-01-05', 0),
      distance('2026-01-07', 182),
      distance('2026-03-30', 40),
      distance('2026-04-06', 0),
      distance('2026-04-13', 0),
      distance('2026-04-15', 64),
      distance('2026-06-01', 75),
      distance('2026-06-08', 180),
      distance('2026-12-14', 0),
    ];
    const oneLine: ChartLine[] = [{ id: 'ride', label: 'Ride', width: 2, ...lineLooks.circle }];

    async function renderLine(points: readonly ReturnType<typeof distance>[]) {
      const { element, svg } = await render(true, {
        chart: { ride: points },
        scale: distanceScale('week'),
        lines: oneLine,
      });
      const drawing = getInstanceByDom(element.querySelector<HTMLElement>('[data-testid="drawn-lines"]')!)!;
      return {
        // A marker is moved to its place by a `transform`; a line is drawn where it is.
        lines: [...svg().querySelectorAll('path')]
          .filter((path) => path.getAttribute('stroke') === colours.light.circle && !path.hasAttribute('transform'))
          .map((path) => path.getAttribute('d')!),
        markers: [...svg().querySelectorAll('path[transform]')],
        places: points.map(({ date, kilometers }) =>
          drawing.convertToPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [Date.parse(date), kilometers]),
        ),
      };
    }

    // The curves of a path as ECharts writes it, `M31 217C31 217 40 125 47 125C…`: each one's start, its two control
    // points and its end.
    function curvesOf(path: string) {
      const [start, ...curves] = path.split('C').map((part) => {
        const numbers = part.match(/-?\d+(\.\d+)?/g)!.map(Number);
        return Array.from({ length: numbers.length / 2 }, (_, index): Place => [
          numbers[2 * index],
          numbers[2 * index + 1],
        ]);
      });
      let from = start[0];
      return curves.map(([firstControl, secondControl, to]) => {
        const curve = [from, firstControl, secondControl, to] as const;
        from = to;
        return curve;
      });
    }

    // The curve's y, in pixels, at a part of its way: 0 is its start, 1 its end.
    const heightAt = (curve: ReturnType<typeof curvesOf>[number], part: number) => {
      const rest = 1 - part;
      const [from, firstControl, secondControl, to] = curve.map(([, y]) => y);
      return (
        rest ** 3 * from + 3 * rest ** 2 * part * firstControl + 3 * rest * part ** 2 * secondControl + part ** 3 * to
      );
    };

    // AC-1 and AC-4
    it('is the same on every line, and never on the bars', async () => {
      const { element } = await render(true, {
        chart: { all: uneven, ride: uneven, run: uneven },
        scale: distanceScale('week'),
        lines: [
          { id: 'all', label: 'All rides', isBars: true, width: 0, ...barLook },
          ...oneLine,
          { id: 'run', label: 'Run', width: 2, ...lineLooks.triangle },
        ],
      });
      const drawing = getInstanceByDom(element.querySelector<HTMLElement>('[data-testid="drawn-lines"]')!)!;
      const series = drawing.getOption()['series'] as { id: string; type: string; smooth?: number }[];
      const drawnAs = (id: string) => series.find((one) => one.id === id)!;

      expect(drawnAs('ride')).toMatchObject({ type: 'line', smooth: 0.5 });
      expect(drawnAs('run')).toMatchObject({ type: 'line', smooth: 0.5 });
      expect(drawnAs('all').type).toBe('bar');
      expect(drawnAs('all').smooth).toBeUndefined();
    });

    // AC-1 and AC-2
    it('goes through every point, and never above or below the two it joins', async () => {
      const { lines: drawn, places } = await renderLine(uneven);

      expect(drawn).toHaveLength(1);
      const curves = curvesOf(drawn[0]);
      expect(curves).toHaveLength(uneven.length - 1);
      for (const [index, curve] of curves.entries()) {
        for (const axis of [0, 1]) {
          expect(curve[0][axis]).toBeCloseTo(places[index][axis], 0);
          expect(curve[3][axis]).toBeCloseTo(places[index + 1][axis], 0);
        }
        const heights = Array.from({ length: 101 }, (_, step) => heightAt(curve, step / 100));
        const ends = [curve[0][1], curve[3][1]];
        // In pixels; the path's own numbers are rounded.
        expect(Math.min(...heights)).toBeGreaterThanOrEqual(Math.min(...ends) - 0.01);
        expect(Math.max(...heights)).toBeLessThanOrEqual(Math.max(...ends) + 0.01);
      }
      // Really curved, not straight lines written as curves.
      const [from, , , to] = curves[1];
      expect(Math.abs(heightAt(curves[1], 0.25) - (from[1] + (to[1] - from[1]) * 0.25))).toBeGreaterThan(1);
    });

    // AC-3
    it('leaves a line of two points straight', async () => {
      const { lines: drawn, markers } = await renderLine([distance('2026-12-07', 0), distance('2026-12-14', 64)]);

      expect(drawn).toHaveLength(1);
      expect(markers).toHaveLength(2);
      const numbers = drawn[0].match(/-?\d+(\.\d+)?/g)!.map(Number);
      const places = Array.from({ length: numbers.length / 2 }, (_, index) => numbers.slice(2 * index, 2 * index + 2));
      const [from, to] = [places[0], places.at(-1)!];
      for (const [x, y] of places) {
        expect(y).toBeCloseTo(from[1] + ((x - from[0]) / (to[0] - from[0])) * (to[1] - from[1]), 0);
      }
    });

    // AC-3
    it('leaves one point a marker', async () => {
      const { lines: drawn, markers } = await renderLine([distance('2026-12-14', 64)]);

      expect(markers).toHaveLength(1);
      expect(drawn.filter((path) => /[LC]/.test(path))).toEqual([]);
    });
  });

  // Task 91, AC-21
  describe('strokes', () => {
    const strokeLines: ChartLine[] = [
      { id: 'fitness', label: 'Fitness', width: lineStrokes.thick.width, ...lineLooks.circle, stroke: 'thick' },
      { id: 'fatigue', label: 'Fatigue', width: lineStrokes.thin.width, ...lineLooks.triangle, stroke: 'thin' },
      { id: 'form', label: 'Form', width: lineStrokes.dashed.width, ...lineLooks.diamond, stroke: 'dashed' },
    ];
    const { circle, triangle, diamond } = colours.light;

    async function renderDays(count: number) {
      const days = Array.from({ length: count }, (_, day) =>
        new Date(Date.UTC(2026, 11, 17 - (count - 1 - day))).toISOString().slice(0, 10),
      );
      const wave = (height: number) => days.map((date, day) => ({ date, value: Math.round(height * Math.sin(day)) }));
      const { svg } = await render(true, {
        chart: { fitness: wave(40), fatigue: wave(60), form: wave(-20) },
        scale: loadScale,
        lines: strokeLines,
      });
      const paths = [...svg().querySelectorAll('path')];
      return {
        dots: paths.filter((path) => path.hasAttribute('transform')).map((path) => path.getAttribute('fill')),
        // A line of one point is written as a path too, with nowhere to go.
        drawn: paths
          .filter((path) => !path.hasAttribute('transform') && /[LC]/.test(path.getAttribute('d')!))
          .filter((path) => [circle, triangle, diamond].includes(path.getAttribute('stroke')!))
          .map((path) => ({
            colour: path.getAttribute('stroke'),
            width: path.getAttribute('stroke-width'),
            dashes: path.getAttribute('stroke-dasharray'),
          })),
      };
    }

    it.each([372, 2])('tell the lines of %i days apart, without markers', async (count) => {
      const { drawn, dots } = await renderDays(count);

      expect(drawn).toEqual([
        { colour: circle, width: '4', dashes: null },
        { colour: triangle, width: '1.5', dashes: null },
        { colour: diamond, width: '2', dashes: expect.stringMatching(/^5[ ,]3\.5$/) },
      ]);
      expect(dots).toEqual([]);
    });

    it('leave a dot for each line on a single day', async () => {
      const { drawn, dots } = await renderDays(1);

      expect(drawn).toEqual([]);
      expect(dots).toEqual([circle, triangle, diamond]);
    });
  });

  // Task 76, AC-7 and AC-8
  describe('bars', () => {
    const barLines: ChartLine[] = [
      { id: 'all', label: 'All rides', isBars: true, width: 0, ...barLook },
      { id: 'ride', label: 'Ride', width: 2, ...lineLooks.circle },
    ];
    const weeks = Array.from({ length: 14 }, (_, week) =>
      new Date(Date.UTC(2026, 8, 21 + 7 * week)).toISOString().slice(0, 10),
    );
    const months = Array.from({ length: 13 }, (_, month) =>
      new Date(Date.UTC(2025, 11 + month, 1)).toISOString().slice(0, 10),
    );
    // Leap years among them.
    const yearsTo2026 = (count: number) => Array.from({ length: count }, (_, index) => `${2027 - count + index}`);
    const firstDays = (years: readonly string[]) => years.map((year) => `${year}-01-01`);
    const totalColour = '#c0ffee';

    async function renderBars(dates: readonly string[], pointSpan: PointSpan, total: number) {
      style.textContent += ` :root { --chart-total: ${totalColour}; }`;
      const rendered = await render(true, {
        chart: {
          all: dates.map((date) => distance(date, total)),
          ride: dates.map((date) => distance(date, total / 2)),
        },
        scale: distanceScale(pointSpan),
        lines: barLines,
      });
      const paths = [...rendered.svg().querySelectorAll('path')];
      const isBar = (path: SVGPathElement) => path.getAttribute('fill')?.toLowerCase() === totalColour;
      const bars = paths.filter(isBar).map((path) => {
        // From its corner, its width to the right, as ECharts writes it: `M220 176l40 0l0 -101.5l-40 0Z`.
        const [left, , width] = path
          .getAttribute('d')!
          .match(/-?\d+(\.\d+)?/g)!
          .map(Number);
        return { left, right: left + width };
      });
      const drawing = getInstanceByDom(rendered.element.querySelector<HTMLElement>('[data-testid="drawn-lines"]')!)!;
      return { ...rendered, paths, isBar, bars, drawing };
    }

    it.each([
      { what: '14 weeks', dates: weeks, pointSpan: 'week' },
      { what: '13 months', dates: months, pointSpan: 'month' },
      { what: 'one week', dates: weeks.slice(0, 1), pointSpan: 'week' },
      { what: 'one month', dates: months.slice(0, 1), pointSpan: 'month' },
      // Task 87, AC-12
      { what: '16 years', dates: firstDays(yearsTo2026(16)), pointSpan: 'year' },
      { what: '3 years', dates: firstDays(yearsTo2026(3)), pointSpan: 'year' },
      { what: 'one year', dates: firstDays(yearsTo2026(1)), pointSpan: 'year' },
    ] as const)('are whole and apart, for $what', async ({ dates, pointSpan }) => {
      const { bars, drawing } = await renderBars(dates, pointSpan, 64);

      expect(bars).toHaveLength(dates.length);
      const { min, max } = (drawing.getOption()['xAxis'] as { min: number; max: number }[])[0];
      const [axisLeft, axisRight] = [min, max].map((time) => drawing.convertToPixel({ xAxisIndex: 0 }, time));
      // The axis ends where `dateAxis` says, at the drawing's right margin: ECharts adds no room of its own.
      expect(axisRight).toBeCloseTo(size.width - 16, 0);
      expect(bars[0].left).toBeGreaterThanOrEqual(axisLeft);
      expect(bars.at(-1)!.right).toBeLessThanOrEqual(axisRight);
      for (const [index, bar] of bars.entries()) {
        expect(bar.right - bar.left).toBeGreaterThan(4);
        expect(bar.right - bar.left).toBeLessThanOrEqual(41);
        if (index > 0) {
          expect(bar.left).toBeGreaterThan(bars[index - 1].right);
        }
      }
    });

    it('stand behind the lines', async () => {
      const { paths, isBar } = await renderBars(weeks, 'week', 64);
      const ofTheLine = paths.findIndex((path) => path.getAttribute('stroke') === colours.light.circle);

      expect(paths.map(isBar).lastIndexOf(true)).toBeLessThan(ofTheLine);
    });

    it('are under the end of the axis, which counts the total', async () => {
      const { labels } = await renderBars(weeks, 'week', 64);

      expect(labels()).toEqual(expect.arrayContaining(['0 km', '80 km']));
    });

    it('leave each month named once, and none without a bar', async () => {
      const { labels } = await renderBars(months, 'month', 64);
      const named = labels().filter((label) => /\d{4}$/.test(label!));

      expect(new Set(named).size).toBe(named.length);
      expect(named).not.toContain('Nov 2025');
      expect(named.length).toBeGreaterThan(2);
    });

    // Task 87, AC-12. The date axis' labels are those without a unit.
    const datesNamed = (labels: (string | null)[]) => labels.filter((label) => !label!.includes('km'));

    it.each([
      { count: 1, width: 330 },
      { count: 3, width: 330 },
      { count: 16, width: 700 },
      { count: 16, width: 900 },
    ])('have each of $count years under them, once, on $width px', async ({ count, width }) => {
      size.width = width;
      const { labels } = await renderBars(firstDays(yearsTo2026(count)), 'year', 1230);

      expect(datesNamed(labels())).toEqual(yearsTo2026(count));
      expect(labels()).toEqual(expect.arrayContaining(['0 km', '1500 km']));
    });

    it('have only some of the years under them where not all fit, and still are whole and apart', async () => {
      size.width = 330;
      const years = yearsTo2026(16);
      const { labels, bars } = await renderBars(firstDays(years), 'year', 1230);
      const named = datesNamed(labels());

      expect(named.length).toBeGreaterThan(2);
      expect(named.length).toBeLessThan(16);
      expect(new Set(named).size).toBe(named.length);
      expect(years).toEqual(expect.arrayContaining(named));
      expect(bars).toHaveLength(16);
      for (const [index, bar] of bars.entries()) {
        expect(bar.right - bar.left).toBeGreaterThan(4);
        expect(index === 0 || bar.left > bars[index - 1].right).toBe(true);
      }
    });
  });

  // Task 93
  describe('trend', () => {
    const years = ['2022-01-01', '2023-01-01', '2024-01-01', '2025-01-01', '2026-01-01'];
    const chart = {
      total: [1000, 1900, 1600, 2300, 400].map((kilometers, index) => distance(years[index], kilometers)),
      ride: [900, 1500, 1200, 2000, 300].map((kilometers, index) => distance(years[index], kilometers)),
    };
    const trendLines: ChartLine[] = [
      { id: 'total', label: 'All rides', isBars: true, width: 0, ...barLook },
      { id: 'ride', label: 'Ride', width: 2, ...lineLooks.circle },
    ];
    const barColour = '#c0ffee';
    const trendColour = '#decade';
    const trendOf = (from: number, to: number, look = barTrendLook): ChartTrend => ({
      label: 'Trend',
      look,
      from: { date: years[0], height: from },
      to: { date: years[3], height: to },
      sentence: '',
    });

    async function renderTrend(trend?: ChartTrends) {
      style.textContent += ` :root { --chart-total: ${barColour}; --chart-total-trend: ${trendColour}; }`;
      const rendered = await render(true, { chart, scale: distanceScale('year'), lines: trendLines, trend });
      const drawing = getInstanceByDom(rendered.element.querySelector<HTMLElement>('[data-testid="drawn-lines"]')!)!;
      // Without the shapes that only clip others.
      const paths = () => [...rendered.svg().querySelectorAll('path')].filter((path) => !path.closest('defs'));
      return {
        ...rendered,
        paths,
        trends: () => paths().filter((path) => path.hasAttribute('stroke-dasharray')),
        place: (date: string, height: number) =>
          drawing.convertToPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [Date.parse(date), height]),
        xAxis: () => (drawing.getOption()['xAxis'] as { min: number; max: number }[])[0],
      };
    }
    const placesOf = (path: SVGPathElement) => {
      const numbers = path
        .getAttribute('d')!
        .match(/-?\d+(\.\d+)?/g)!
        .map(Number);
      return Array.from({ length: numbers.length / 2 }, (_, index) => numbers.slice(2 * index, 2 * index + 2));
    };

    // AC-13
    it('is one straight dashed line between its two ends, over the bars and the lines, which keep their curves', async () => {
      const plain = await renderTrend();
      expect(plain.trends()).toEqual([]);
      const drawnWithout = plain.paths().map((path) => path.getAttribute('d'));
      plain.fixture.destroy();

      const { trends, paths, place } = await renderTrend(trendOf(1160, 2240));

      expect(trends()).toHaveLength(1);
      const [trend] = trends();
      expect(trend.getAttribute('stroke')).toBe(trendColour);
      expect(trend.getAttribute('stroke-width')).toBe('2');
      expect(trend.getAttribute('stroke-dasharray')).toMatch(/^5[ ,]3\.5$/);
      expect(trend.getAttribute('d')).not.toContain('C');
      const places = placesOf(trend);
      expect(places).toHaveLength(2);
      for (const [index, end] of [place(years[0], 1160), place(years[3], 2240)].entries()) {
        expect(places[index][0]).toBeCloseTo(end[0], 0);
        expect(places[index][1]).toBeCloseTo(end[1], 0);
      }
      // One more path, so no marker either, and every other as it was.
      expect(paths()).toHaveLength(drawnWithout.length + 1);
      expect(
        paths()
          .filter((path) => path !== trend)
          .map((path) => path.getAttribute('d')),
      ).toEqual(drawnWithout);
      const isUnder = (path: SVGPathElement) =>
        path.getAttribute('fill') === barColour ||
        (path.getAttribute('stroke') === colours.light.circle && !path.hasAttribute('transform'));
      expect(paths().filter(isUnder)).toHaveLength(6);
      expect(paths().map(isUnder).lastIndexOf(true)).toBeLessThan(paths().indexOf(trend));
    });

    // AC-13
    it("has its line's colour with that line's look, and goes with a null", async () => {
      const { fixture, trends } = await renderTrend(trendOf(1160, 2240, trendLook(lineLooks.circle)));
      expect(trends().map((path) => path.getAttribute('stroke'))).toEqual([colours.light.circle]);

      fixture.componentRef.setInput('trend', null);
      await fixture.whenStable();
      expect(trends()).toEqual([]);
    });

    // AC-14
    it('has room above every bar, and is cut at 0 km where it goes below', async () => {
      const { trends, place, svg, labels } = await renderTrend(trendOf(2600, -300));

      expect(labels()).toEqual(expect.arrayContaining(['0 km', '3000 km']));
      const [trend] = trends();
      // Not moved: it keeps its slope.
      expect(placesOf(trend)[1][1]).toBeCloseTo(place(years[3], -300)[1], 0);
      const clipId = /url\(#(.+)\)/.exec(trend.closest('[clip-path]')!.getAttribute('clip-path')!)![1];
      const edges = placesOf(svg().querySelector<SVGPathElement>(`[id="${clipId}"] path`)!);
      // `M x y l width 0 l 0 height …`: the lower edge is one height below the corner.
      const lowerEdge = edges[0][1] + edges[2][1];
      expect(Math.abs(lowerEdge - place(years[0], 0)[1])).toBeLessThanOrEqual(1.5);
    });

    // Task 130, AC-9 and AC-12
    it('can be several, each in its colour, all with room on the axis, and one can go', async () => {
      const ofTotal = { ...trendOf(1160, 2240), id: 'total' };
      const ofRide = { ...trendOf(2900, 3600, trendLook(lineLooks.circle)), id: 'ride' };
      const { fixture, trends, labels, place } = await renderTrend([ofTotal, ofRide]);

      expect(trends().map((path) => path.getAttribute('stroke'))).toEqual([trendColour, colours.light.circle]);
      expect(labels()).toContain('4000 km');

      fixture.componentRef.setInput('trend', [ofRide]);
      await fixture.whenStable();
      expect(trends().map((path) => path.getAttribute('stroke'))).toEqual([colours.light.circle]);
      expect(placesOf(trends()[0])[1][1]).toBeCloseTo(place(years[3], 3600)[1], 0);
    });

    // AC-16
    it('adds no date for a tap to find, nor to the date axis', async () => {
      const plain = await renderTrend();
      const axis = plain.xAxis();
      plain.fixture.destroy();
      // Between two points, which no real trend is, so that a date of its own would be found.
      const trend = { ...trendOf(1160, 2240), from: { date: '2022-07-02', height: 0 } };
      const { svg, picked, place, xAxis } = await renderTrend(trend);

      svg().dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: place('2022-06-20', 0)[0], clientY: 90 }));

      expect(picked).toEqual(['2022-01-01']);
      expect([xAxis().min, xAxis().max]).toEqual([axis.min, axis.max]);
    });
  });

  // AC-22
  it("takes the new theme's colours when it changes", async () => {
    const { fixture, theme, strokes } = await render();

    theme.toggle();
    await fixture.whenStable();

    for (const colour of Object.values(colours.dark)) {
      expect(strokes()).toContain(colour);
    }
    expect(strokes()).not.toContain(colours.light.circle);
  });

  // AC-22
  it.each([
    { reducedMotion: true, animates: false },
    { reducedMotion: false, animates: true },
  ])('animates: $animates, with reduced motion $reducedMotion', async ({ reducedMotion, animates }) => {
    const { element } = await render(reducedMotion);

    expect(
      getInstanceByDom(element.querySelector<HTMLElement>('[data-testid="drawn-lines"]')!)!.getOption()['animation'],
    ).toBe(animates);
  });

  // AC-16
  it('turns a tap anywhere into the nearest date, and marks the date it is given', async () => {
    const { fixture, element, picked, svg } = await render();
    const pathsBefore = svg().querySelectorAll('path').length;
    // From the first date, near the left edge, to the last, at the right one.
    for (const x of [70, 310, 590]) {
      svg().dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: x, clientY: 90 }));
    }
    expect(picked).toEqual(['2026-12-05', '2026-12-12', '2026-12-19']);

    fixture.componentRef.setInput('markedDate', '2026-12-12');
    await fixture.whenStable();
    expect(element.querySelectorAll('svg path').length).toBeGreaterThan(pathsBefore);
  });

  // Task 79
  describe('with a pointer', () => {
    // Where the first, the middle and the last date are.
    const [first, middle, last] = [70, 310, 590];

    // A real pointer moves over what is drawn, and its events bubble to the chart; leaving doesn't bubble.
    function pointer(element: HTMLElement, pointerType: string) {
      const send = (type: string, x: number, sentAs = pointerType) =>
        element
          .querySelector('svg')!
          .dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: 90, pointerType: sentAs }));
      const leave = () => element.dispatchEvent(new PointerEvent('pointerleave', { pointerType }));
      return {
        move: (x: number) => send('pointermove', x),
        leave,
        click: (x: number) => {
          send('pointerdown', x);
          send('pointerup', x);
          send('click', x);
        },
        // The finger is gone once it lifts, before the click.
        tap: (x: number, clickSentAs = pointerType) => {
          send('pointerdown', x);
          send('pointermove', x);
          send('pointerup', x);
          leave();
          send('click', x, clickSentAs);
        },
      };
    }

    // AC-1 and AC-3
    it('follows a mouse to the nearest date, until it leaves', async () => {
      const { element, hovered, picked } = await render();
      const mouse = pointer(element, 'mouse');

      for (const x of [first, middle, last]) {
        mouse.move(x);
      }
      mouse.leave();

      expect(hovered).toEqual(['2026-12-05', '2026-12-12', '2026-12-19', null]);
      expect(picked).toEqual([]);
    });

    // AC-4
    it("ignores a mouse's click, once or twice", async () => {
      const { element, hovered, picked } = await render();
      const mouse = pointer(element, 'mouse');

      mouse.move(middle);
      mouse.click(middle);
      mouse.click(middle);

      expect(picked).toEqual([]);
      expect(hovered).toEqual(['2026-12-12']);
    });

    // AC-5 and AC-6. After a tap WebKit can call the click a mouse's.
    it.each([
      { pointerType: 'touch', clickSentAs: 'touch' },
      { pointerType: 'touch', clickSentAs: 'mouse' },
      { pointerType: 'pen', clickSentAs: 'pen' },
      { pointerType: 'pen', clickSentAs: 'mouse' },
    ])('takes a tap of a $pointerType, its click sent as $clickSentAs', async ({ pointerType, clickSentAs }) => {
      const { element, hovered, picked } = await render();
      // A mouse's press before it must not count for the tap.
      pointer(element, 'mouse').click(first);

      pointer(element, pointerType).tap(last, clickSentAs);
      pointer(element, pointerType).tap(last, clickSentAs);

      expect(picked).toEqual(['2026-12-19', '2026-12-19']);
      expect(hovered).toEqual([]);
    });

    // AC-6
    it('ignores a pen that hovers', async () => {
      const { element, hovered, picked } = await render();
      const pen = pointer(element, 'pen');

      pen.move(first);
      pen.move(last);
      pen.leave();

      expect(hovered).toEqual([]);
      expect(picked).toEqual([]);
    });

    // AC-2: with the card, which keeps the marked date.
    it('is drawn again only when the nearest date changes', async () => {
      TestBed.configureTestingModule({ deferBlockBehavior: DeferBlockBehavior.Manual });
      setReducedMotion(true);
      const fixture = TestBed.createComponent(ChartCard);
      const inputs = {
        titleId: 'title',
        texts: { title: 'Changes', subtitle: '', lineColumn: 'Line' },
        chart,
        lines,
        scale: measuresScale,
        describePoint: (_id: string, { date }: ChartPoint) => ({ value: '', date }),
        failed: false,
        loading: false,
        hasLines: true,
        period: 'ONE_YEAR',
        today: Date.UTC(2026, 11, 17),
      };
      for (const [name, value] of Object.entries(inputs)) {
        fixture.componentRef.setInput(name, value);
      }
      await fixture.whenStable();
      await (await fixture.getDeferBlocks())[0].render(DeferBlockState.Complete);
      await fixture.whenStable();
      const element = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('app-lines-chart')!;
      const drawing = getInstanceByDom(element.querySelector<HTMLElement>('[data-testid="drawn-lines"]')!)!;
      const draw = vi.spyOn(drawing, 'setOption');
      const mouse = pointer(element, 'mouse');

      for (const x of [middle - 5, middle, middle + 5]) {
        mouse.move(x);
        await fixture.whenStable();
      }
      expect(draw).toHaveBeenCalledTimes(1);

      mouse.move(last);
      await fixture.whenStable();
      expect(draw).toHaveBeenCalledTimes(2);
    });
  });

  it('follows the size of its place', async () => {
    const { svg } = await render();

    size.width = 300;
    FakeResizeObserver.all[0].resized();

    expect(svg().getAttribute('width')).toBe('300');
  });

  // Task 73, AC-16 and AC-17
  it('keeps the box beside the marked date, inside the chart, out of the way of taps and screen readers', async () => {
    setReducedMotion(true);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(() => 200);
    const fixture = TestBed.createComponent(BoxHost);
    await fixture.whenStable();
    const box = (fixture.nativeElement as HTMLElement).querySelector('p')!.parentElement!;
    const left = () => parseFloat(box.style.left);

    expect(box.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(box.classList).toContain('pointer-events-none');
    // The first date is near the left edge, the last at the right one.
    expect(left()).toBeGreaterThan(0);
    expect(left()).toBeLessThan(100);
    fixture.componentInstance.markedDate.set('2026-12-19');
    await fixture.whenStable();
    expect(left()).toBeGreaterThan(300);
    expect(left() + 200).toBeLessThan(600);

    size.width = 300;
    FakeResizeObserver.all[0].resized();
    expect(left() + 200).toBeLessThan(300);
  });

  // AC-23
  it('disposes of the drawing and its observer with the page', async () => {
    const { fixture, element } = await render();
    expect(element.querySelector('svg')).not.toBeNull();

    fixture.destroy();

    expect(element.querySelector('svg')).toBeNull();
    expect(FakeResizeObserver.all.map((observer) => observer.disconnected)).toEqual([true]);
  });

  it('has a token, a class and a marker of its own for each look', () => {
    const looks = Object.values(lineLooks);
    for (const key of ['token', 'colourClass', 'marker'] as const) {
      expect(new Set(looks.map((look) => look[key])).size).toBe(looks.length);
    }
  });
});
