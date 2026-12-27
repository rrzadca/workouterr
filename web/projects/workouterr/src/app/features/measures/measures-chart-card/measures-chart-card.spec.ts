import { DeferBlockState, TestBed } from '@angular/core/testing';
import type { BodyChartResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { reloadPage } from '../../../layout/new-version-dialog/reload-page';
import { measuresScale } from '../../charts/chart-format';
import { markersByLine, useFakeLinesChart } from '../../charts/charts.testing';
import { lineLooks } from '../../charts/line-looks';
import { configurePageTests } from '../../../core/testing/page.testing';
import { type ChartCardInputs, chartPoint, emptyChart, renderChartCard } from '../chart-cards.testing';
import { MeasuresChartCard } from './measures-chart-card';

// The weight is the other card's, and so is its trend.
const chart: BodyChartResponse = {
  ...emptyChart,
  weight: [chartPoint('2026-12-05', 83, 0), chartPoint('2026-12-19', 81.6, -1.7)],
  weightTrend: { from: chartPoint('2026-12-05', 83, 0), to: chartPoint('2026-12-19', 81.6, -1.7) },
  arm: [chartPoint('2025-12-30', 35, 0), chartPoint('2026-12-05', 36, 2.9)],
  waist: [chartPoint('2026-12-12', 88, 0), chartPoint('2026-12-15', 86.5, -1.7)],
};
const drawn = { chest: [], arm: chart.arm, waist: chart.waist, leg: [] };

describe('MeasuresChartCard', () => {
  let reloadPageSpy: ReturnType<typeof vi.fn<() => void>>;

  beforeEach(async () => {
    configurePageTests();
    reloadPageSpy = vi.fn<() => void>();
    TestBed.configureTestingModule({
      providers: [{ provide: reloadPage, useValue: reloadPageSpy }],
    });
    await useFakeLinesChart();
  });

  afterEach(() => vi.useRealTimers());

  const render = (inputs: Partial<ChartCardInputs> = {}) => renderChartCard(MeasuresChartCard, { chart, ...inputs });

  // Task 73, AC-13; task 107, AC-6; task 109, AC-1
  it('names every line under the chart, with its colour and marker and without a value', async () => {
    const { element, legend, drawing } = await render();

    expect(legend()).toEqual(['Chest', 'Arm', 'Waist', 'Leg']);
    const markers = [...element.querySelectorAll('li svg')];
    expect(markers.map((marker) => /text-chart-\w+/.exec(marker.getAttribute('class')!)?.[0])).toEqual(
      ['square', 'triangle', 'orange', 'pin'].map((colour) => `text-chart-${colour}`),
    );
    const { square, triangle, diamond, pin } = lineLooks;
    expect(markers.map((marker) => marker.querySelector('path')?.getAttribute('d'))).toEqual(
      [square, triangle, diamond, pin].map(({ marker }) => marker),
    );

    const shown = await drawing();
    expect(shown.lines()!.map(({ id, token, marker }) => [id, token, marker])).toEqual([
      ['chest', '--chart-square', square.marker],
      ['arm', '--chart-triangle', triangle.marker],
      ['waist', '--chart-orange', diamond.marker],
      ['leg', '--chart-pin', pin.marker],
    ]);
    expect(shown.chart()).toEqual(drawn);
    expect(shown.scale()).toBe(measuresScale);
  });

  // Task 107, AC-6
  it("has no trend, nor the weight's sentence", async () => {
    const { drawing, text } = await render();

    expect((await drawing()).trend()).toBeNull();
    expect(text()).not.toMatch(/Trend|Weight|kg/);
  });

  // Task 73, AC-14; task 107, AC-7
  it("shows each started line's value up to a tapped date, with its own date when that is earlier", async () => {
    const { element, fixture, box, drawing } = await render();
    const shown = await drawing();
    // Neither a vertical line nor a box until a tap.
    expect(shown.markedDate()).toBeNull();
    expect(box()).toBeNull();

    shown.datePicked.emit('2026-12-12');
    await fixture.whenStable();

    expect(shown.markedDate()).toBe('2026-12-12');
    expect(box()).toEqual({
      heading: 'Dec 12',
      rows: [
        ['Arm', 'Dec 5', '36 cm', '+2.9%'],
        // A value of that very date has no date of its own.
        ['Waist', '88 cm', '0.0%'],
      ],
    });
    expect(element.querySelectorAll('[data-testid="chart-box"] svg')).toHaveLength(2);

    // Another date: the box moves there.
    shown.datePicked.emit('2026-12-15');
    await fixture.whenStable();
    expect(box()!.heading).toBe('Dec 15');
    expect(box()!.rows.at(-1)).toEqual(['Waist', '86.5 cm', '-1.7%']);
  });

  // Task 109, AC-3
  it("has each line's colour and marker of the legend in the box", async () => {
    const { element, fixture, drawing } = await render();
    (await drawing()).datePicked.emit('2026-12-12');
    await fixture.whenStable();

    const legend = markersByLine(element, 'li');
    expect(legend['Waist'].colourClass).toBe('text-chart-orange');
    expect(markersByLine(element, '[data-testid="chart-box"] [data-row]')).toEqual({
      Arm: legend['Arm'],
      Waist: legend['Waist'],
    });
  });

  // Task 73, AC-15
  it('closes the box when the marked date is tapped again', async () => {
    const { fixture, box, drawing } = await render();
    const shown = await drawing();

    shown.datePicked.emit('2026-12-12');
    await fixture.whenStable();
    shown.datePicked.emit('2026-12-12');
    await fixture.whenStable();

    expect(box()).toBeNull();
    expect(shown.markedDate()).toBeNull();
  });

  // Task 73, AC-15
  it('closes the box when another period is picked', async () => {
    const { element, fixture, box, drawing } = await render();
    const shown = await drawing();
    shown.datePicked.emit('2026-12-12');
    await fixture.whenStable();
    expect(box()).not.toBeNull();

    element.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1].click();
    await fixture.whenStable();

    expect(box()).toBeNull();
  });

  // Task 73, AC-15: the old lines stay until the new period's points come, and a box opened on them would outlive them.
  it('opens no box while other points load', async () => {
    const { fixture, box, drawing } = await render({ loading: true });
    const shown = await drawing();

    shown.datePicked.emit('2026-12-12');
    await fixture.whenStable();
    expect(box()).toBeNull();

    fixture.componentRef.setInput('loading', false);
    await fixture.whenStable();
    shown.datePicked.emit('2026-12-12');
    await fixture.whenStable();
    expect(box()).not.toBeNull();
  });

  // Task 73, AC-15
  it('closes the box when its date has no point any more, for good', async () => {
    const { fixture, box, drawing } = await render();
    const shown = await drawing();
    shown.datePicked.emit('2026-12-12');
    await fixture.whenStable();
    expect(box()).not.toBeNull();

    fixture.componentRef.setInput('chart', { ...chart, waist: chart.waist.slice(1) });
    await fixture.whenStable();
    expect(box()).toBeNull();

    // The date is back: its box isn't.
    fixture.componentRef.setInput('chart', chart);
    await fixture.whenStable();
    expect(box()).toBeNull();
  });

  // AC-17; two of them since task 76 (AC-15)
  // Task 95, AC-1
  it.each([
    { language: 'en', names: ['3 months', '1 year', 'All'] },
    { language: 'pl', names: ['3 miesiące', '1 rok', 'Wszystko'] },
  ] as const)('offers three periods and passes on the one picked, in $language', async ({ language, names }) => {
    await TestBed.inject(LanguageService).use(language);
    const { element, periods } = await render();
    const radios = [...element.querySelectorAll<HTMLInputElement>('input[type="radio"]')];

    expect([...element.querySelectorAll('rad-form-input-radio')].map((radio) => radio.textContent?.trim())).toEqual(
      names,
    );
    expect(radios.map((radio) => radio.checked)).toEqual([true, false, false]);
    radios[2].click();

    expect(periods).toEqual(['ALL']);
  });

  // AC-19
  it('shows one entry as one point at 0%', async () => {
    const { tableRows } = await render({ chart: { ...emptyChart, waist: chart.waist.slice(0, 1) } });

    expect(tableRows()).toEqual([['Waist', 'Dec 12', '88 cm', '0.0%']]);
  });

  // Task 73, AC-13: the legend doesn't move with the period.
  // Task 107, AC-13: weights in the period don't count here.
  it('says so when the period has nothing, and keeps the switch and the legend', async () => {
    const { element, text, legend } = await render({ chart: { ...emptyChart, weight: chart.weight } });

    expect(text()).toContain('Nothing in this period.');
    expect(element.querySelectorAll('input[type="radio"]')).toHaveLength(3);
    expect(legend()).toEqual(['Chest', 'Arm', 'Waist', 'Leg']);
  });

  // Task 107, AC-12
  it('says what will appear when there are no measures at all, without the switch', async () => {
    const { element, text } = await render({ chart: emptyChart, hasEntries: false });

    expect(text()).toContain('Add measures, and this chart will show how they change.');
    expect(text()).not.toContain('Nothing in this period.');
    expect(element.querySelectorAll('input[type="radio"]')).toHaveLength(0);
  });

  // Task 104, AC-1 and AC-2
  it.each([
    ['with its lines', {}],
    ['with an empty period', { chart: emptyChart }],
    ['while its points load', { loading: true, chart: null }],
    ['with no entries at all', { chart: emptyChart, hasEntries: false }],
  ])('has no button %s', async (_, inputs) => {
    const { element } = await render(inputs);

    expect(element.querySelector('h2')?.textContent?.trim()).toBe('Measures over time');
    expect(element.querySelectorAll('button')).toHaveLength(0);
  });

  // AC-20
  it('says so when the points could not be loaded, and asks again', async () => {
    const { alert, clickButton, retries, legend } = await render({ failed: true });

    expect(alert()).toBe("Couldn't load the chart.");
    expect(legend()).toEqual([]);
    await clickButton('Try again');
    expect(retries()).toBe(1);
  });

  it("offers a reload when the drawing's code could not be loaded, and keeps the legend", async () => {
    const { alert, clickButton, drawing, legend } = await render();
    await drawing(DeferBlockState.Error);

    expect(alert()).toBe("Couldn't draw the chart.");
    expect(legend()).toHaveLength(4);
    await clickButton('Reload the page');
    expect(reloadPageSpy).toHaveBeenCalledOnce();
  });

  // AC-21
  it('gives screen readers a table of every point, in the language on screen', async () => {
    const { fixture, tableRows, element } = await render();

    expect(element.querySelector('caption')?.textContent?.trim()).toBe('Every point of the chart');
    expect(tableRows()).toEqual([
      ['Arm', 'Dec 30, 2025', '35 cm', '0.0%'],
      ['Arm', 'Dec 5', '36 cm', '+2.9%'],
      ['Waist', 'Dec 12', '88 cm', '0.0%'],
      ['Waist', 'Dec 15', '86.5 cm', '-1.7%'],
    ]);

    await TestBed.inject(LanguageService).use('pl');
    await fixture.whenStable();
    expect(tableRows()).toEqual([
      ['Ramię', '30 gru 2025', '35 cm', '0,0%'],
      ['Ramię', '5 gru', '36 cm', '+2,9%'],
      ['Talia', '12 gru', '88 cm', '0,0%'],
      ['Talia', '15 gru', '86,5 cm', '-1,7%'],
    ]);
  });
});
