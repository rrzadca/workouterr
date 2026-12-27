import { TestBed } from '@angular/core/testing';
import type { BodyChartResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { configurePageTests } from '../../../core/testing/page.testing';
import { weightScale } from '../../charts/chart-format';
import { useFakeLinesChart } from '../../charts/charts.testing';
import { lineLooks, trendLook } from '../../charts/line-looks';
import { type ChartCardInputs, chartPoint, emptyChart, renderChartCard } from '../chart-cards.testing';
import { WeightChartCard } from './weight-chart-card';

// Today is Thursday 17 December 2026, so the last point is ahead of it. The measures are the other card's.
const chart: BodyChartResponse = {
  ...emptyChart,
  weight: [chartPoint('2026-12-05', 83, 0), chartPoint('2026-12-12', 82.4, -0.7), chartPoint('2026-12-19', 82.2, -1)],
  waist: [chartPoint('2026-12-15', 86.5, 0)],
};
const withTrend: BodyChartResponse = {
  ...chart,
  weightTrend: { from: chartPoint('2026-12-05', 83, 0.1), to: chartPoint('2026-12-19', 81.6, -1.6) },
};

describe('WeightChartCard', () => {
  beforeEach(async () => {
    configurePageTests();
    await useFakeLinesChart();
  });

  afterEach(() => vi.useRealTimers());

  const render = (inputs: Partial<ChartCardInputs> = {}) => renderChartCard(WeightChartCard, { chart, ...inputs });

  // Task 107, AC-1
  it("has the weight's line alone, in kg", async () => {
    const { element, legend, drawing, tableRows } = await render({ chart: withTrend });

    expect(element.querySelector('h2')?.textContent?.trim()).toBe('Weight over time');
    expect(legend()).toEqual(['Weight', 'Trend']);
    const shown = await drawing();
    expect(shown.chart()).toEqual({ weight: chart.weight });
    expect(shown.scale()).toBe(weightScale);
    expect(shown.lines()).toMatchObject([{ id: 'weight', ...lineLooks.circle }]);
    expect(tableRows()).toHaveLength(3);
  });

  // Task 107, AC-4
  it('has its trend, drawn and written in kg', async () => {
    const { legend, drawing, fixture, text } = await render({ chart: withTrend });

    const shown = await drawing();
    expect(shown.trend()).toMatchObject({
      look: trendLook(lineLooks.circle),
      from: { date: '2026-12-05', height: 83 },
      to: { date: '2026-12-19', height: 81.6 },
    });
    expect(text()).toContain('Trend: from 83.0 kg to 81.6 kg.');

    await TestBed.inject(LanguageService).use('pl');
    await fixture.whenStable();
    expect(legend()).toEqual(['Waga', 'Trend']);
    expect(text()).toContain('Trend: od 83,0 kg do 81,6 kg.');
  });

  // Task 107, AC-4
  it.each([
    ['a null', { ...chart, weightTrend: null }],
    ['an answer without the field', chart],
  ])('has no trend with %s', async (_, answer) => {
    const { legend, drawing, text } = await render({ chart: answer });

    expect(legend()).toEqual(['Weight']);
    expect((await drawing()).trend()).toBeNull();
    expect(text()).not.toContain('Trend');
  });

  // Task 107, AC-5: the point stands for its week, which heads the box in place of a date.
  it('heads the box by the week, written once', async () => {
    const { fixture, box, drawing } = await render();
    const shown = await drawing();
    expect(box()).toBeNull();

    shown.datePicked.emit('2026-12-19');
    await fixture.whenStable();
    expect(box()).toEqual({ heading: 'This week', rows: [['Weight', '82.2 kg', '-1.0%']] });

    shown.datePicked.emit('2026-12-12');
    await fixture.whenStable();
    expect(box()).toEqual({
      heading: expect.stringMatching(/^Dec 7\s*–\s*13$/) as string,
      rows: [['Weight', '82.4 kg', '-0.7%']],
    });

    await TestBed.inject(LanguageService).use('pl');
    shown.datePicked.emit('2026-12-19');
    await fixture.whenStable();
    expect(box()).toEqual({ heading: 'Ten tydzień', rows: [['Waga', '82,2 kg', '-1,0%']] });
  });

  it('gives screen readers a table of the weeks', async () => {
    const { tableRows } = await render();

    expect(tableRows()).toEqual([
      ['Weight', expect.stringMatching(/^Nov 30\s*–\s*Dec 6$/), '83.0 kg', '0.0%'],
      ['Weight', expect.stringMatching(/^Dec 7\s*–\s*13$/), '82.4 kg', '-0.7%'],
      ['Weight', 'This week', '82.2 kg', '-1.0%'],
    ]);
  });

  // Task 107, AC-9
  it('offers three periods and passes on the one picked', async () => {
    const { element, periods } = await render();
    const radios = [...element.querySelectorAll<HTMLInputElement>('input[type="radio"]')];

    expect(radios.map((radio) => radio.checked)).toEqual([true, false, false]);
    radios[2].click();

    expect(periods).toEqual(['ALL']);
  });

  // Task 107, AC-13: with measures in the period, which don't count here.
  it('says so when the period has no weight, and keeps the switch and the legend', async () => {
    const { element, text, legend } = await render({ chart: { ...chart, weight: [] } });

    expect(text()).toContain('Nothing in this period.');
    expect(element.querySelectorAll('input[type="radio"]')).toHaveLength(3);
    expect(legend()).toEqual(['Weight']);
  });

  // Task 107, AC-12
  it('says what will appear without any weight, with neither the switch nor the legend', async () => {
    const { element, text, legend } = await render({ chart: emptyChart, hasEntries: false });

    expect(text()).toBe('Weight over time Add a weight, and this chart will show how it changes.');
    expect(element.querySelectorAll('input[type="radio"]')).toHaveLength(0);
    expect(legend()).toEqual([]);
  });

  // Task 107, AC-11
  it('says so when the points could not be loaded, and asks again', async () => {
    const { alert, clickButton, retries } = await render({ failed: true });

    expect(alert()).toBe("Couldn't load the chart.");
    await clickButton('Try again');
    expect(retries()).toBe(1);
  });
});
