import { DeferBlockState, TestBed } from '@angular/core/testing';
import type { BodyChartPeriod, BodyChartResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { reloadPage } from '../../../layout/new-version-dialog/reload-page';
import { FakeLinesChart, useFakeLinesChart } from '../../charts/charts.testing';
import { lineLooks, trendLook } from '../../charts/line-looks';
import { configurePageTests, screenOf } from '../../../core/testing/page.testing';
import { ChangesCard } from './changes-card';

const point = (date: string, value: number, changePercent: number) => ({ date, value, changePercent });
const empty: BodyChartResponse = { weight: [], chest: [], arm: [], waist: [], leg: [] };
// Today is Thursday 17 December 2026, so the weight's last point is ahead of it.
const chart: BodyChartResponse = {
  ...empty,
  weight: [point('2026-12-05', 83, 0), point('2026-12-12', 82.4, -0.7), point('2026-12-19', 81.6, -1.7)],
  arm: [point('2025-12-30', 35, 0), point('2026-12-05', 36, 2.9)],
  waist: [point('2026-12-15', 86.5, 0)],
};

describe('ChangesCard', () => {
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

  async function render(
    inputs: Partial<{
      chart: BodyChartResponse | null;
      failed: boolean;
      loading: boolean;
      hasEntries: boolean;
      hasMeasures: boolean;
    }>,
  ) {
    const fixture = TestBed.createComponent(ChangesCard);
    const periods: BodyChartPeriod[] = [];
    let retries = 0;
    let listsOpened = 0;
    const all = {
      chart,
      failed: false,
      loading: false,
      hasEntries: true,
      hasMeasures: true,
      period: 'THREE_MONTHS',
      today: Date.UTC(2026, 11, 17),
      ...inputs,
    };
    for (const [name, value] of Object.entries(all)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.componentInstance.periodPicked.subscribe((period) => periods.push(period));
    fixture.componentInstance.retry.subscribe(() => retries++);
    fixture.componentInstance.entriesTapped.subscribe(() => listsOpened++);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const cells = (selector: string, cell: string) =>
      [...element.querySelectorAll(selector)].map((row) =>
        [...row.querySelectorAll(cell)].map((part) => part.textContent?.replace(/\s+/g, ' ').trim()),
      );
    const drawing = async (state: DeferBlockState) => {
      await (await fixture.getDeferBlocks())[0].render(state);
      await fixture.whenStable();
      return fixture.debugElement.query((node) => node.componentInstance instanceof FakeLinesChart)
        ?.componentInstance as FakeLinesChart;
    };
    return {
      ...screenOf(fixture),
      fixture,
      element,
      periods,
      retries: () => retries,
      listsOpened: () => listsOpened,
      entriesButton: () => element.querySelector<HTMLButtonElement>('[data-entries] button'),
      text: () => element.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      legend: () => [...element.querySelectorAll('li')].map((line) => line.textContent?.trim()),
      // The box at the tapped date: its heading and its rows; null while there is none.
      box() {
        const box = element.querySelector('app-lines-chart [data-testid="chart-box"]');
        return (
          box && {
            heading: box.querySelector('[data-part="heading"]')?.textContent?.trim(),
            rows: cells('[data-testid="chart-box"] [data-row]', '[data-part]').map((row) =>
              row.map((part) => part?.replace(/\s/g, ' ')),
            ),
          }
        );
      },
      tableRows: () => cells('tbody tr', 'th, td'),
      drawing,
    };
  }

  // Task 73, AC-13
  it('names every line under the chart, with its colour and marker and without a value', async () => {
    const { element, legend, drawing } = await render({});

    expect(legend()).toEqual(['Weight', 'Chest', 'Arm', 'Waist', 'Leg']);
    const markers = [...element.querySelectorAll('li svg')];
    expect(markers.map((marker) => /text-chart-\w+/.exec(marker.getAttribute('class')!)?.[0])).toEqual(
      ['circle', 'square', 'triangle', 'diamond', 'pin'].map((look) => `text-chart-${look}`),
    );
    expect(new Set(markers.map((marker) => marker.querySelector('path')?.getAttribute('d'))).size).toBe(5);

    const shown = await drawing(DeferBlockState.Complete);
    expect(shown.chart()).toEqual(chart);
  });

  // Task 93, AC-15 to AC-17
  it("has the weight's trend, in % on the chart and in kg for screen readers", async () => {
    const { legend, drawing, fixture, text, tableRows } = await render({
      chart: {
        ...chart,
        weightTrend: { from: point('2026-12-05', 83, 0.1), to: point('2026-12-19', 81.6, -1.6) },
      },
    });

    expect(legend()).toEqual(['Weight', 'Chest', 'Arm', 'Waist', 'Leg', 'Weight trend']);
    const shown = await drawing(DeferBlockState.Complete);
    expect(shown.trend()).toMatchObject({
      look: trendLook(lineLooks.circle),
      from: { date: '2026-12-05', height: 0.1 },
      to: { date: '2026-12-19', height: -1.6 },
    });
    // The five lines alone.
    expect(shown.chart()).toEqual(chart);
    expect(tableRows()).toHaveLength(6);
    expect(text()).toContain('Trend: from 83.0 kg to 81.6 kg.');

    await TestBed.inject(LanguageService).use('pl');
    await fixture.whenStable();
    expect(legend().at(-1)).toBe('Trend wagi');
    expect(text()).toContain('Trend: od 83,0 kg do 81,6 kg.');
  });

  // Task 93, AC-15
  it.each([
    ['a null', { ...chart, weightTrend: null }],
    ['an answer without the field', chart],
  ])('has no trend with %s', async (_, answer) => {
    const { legend, drawing, text } = await render({ chart: answer });

    expect(legend()).toEqual(['Weight', 'Chest', 'Arm', 'Waist', 'Leg']);
    const shown = await drawing(DeferBlockState.Complete);
    expect(shown.trend()).toBeNull();
    expect(shown.chart()).toEqual(chart);
    expect(text()).not.toContain('Trend');
  });

  // Task 73, AC-14
  it("shows each started line's value up to a tapped date, with its own date when that is earlier", async () => {
    const { element, fixture, box, drawing } = await render({});
    const shown = await drawing(DeferBlockState.Complete);
    // Neither a vertical line nor a box until a tap.
    expect(shown.markedDate()).toBeNull();
    expect(box()).toBeNull();

    shown.datePicked.emit('2026-12-12');
    await fixture.whenStable();

    expect(shown.markedDate()).toBe('2026-12-12');
    expect(box()).toEqual({
      heading: 'Dec 12',
      rows: [
        // The weight stands for its week.
        ['Weight', expect.stringMatching(/^Dec 7\s*–\s*13$/), '82.4 kg', '-0.7%'],
        ['Arm', 'Dec 5', '36 cm', '+2.9%'],
      ],
    });
    expect(element.querySelectorAll('[data-testid="chart-box"] svg')).toHaveLength(2);

    // Another date: the box moves there. A value of that very date has no date of its own.
    shown.datePicked.emit('2026-12-15');
    await fixture.whenStable();
    expect(box()!.heading).toBe('Dec 15');
    expect(box()!.rows.at(-1)).toEqual(['Waist', '86.5 cm', '0.0%']);
  });

  // Task 73, AC-15
  it('closes the box when the marked date is tapped again', async () => {
    const { fixture, box, drawing } = await render({});
    const shown = await drawing(DeferBlockState.Complete);

    shown.datePicked.emit('2026-12-12');
    await fixture.whenStable();
    shown.datePicked.emit('2026-12-12');
    await fixture.whenStable();

    expect(box()).toBeNull();
    expect(shown.markedDate()).toBeNull();
  });

  // Task 73, AC-15
  it('closes the box when another period is picked', async () => {
    const { element, fixture, box, drawing } = await render({});
    const shown = await drawing(DeferBlockState.Complete);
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
    const shown = await drawing(DeferBlockState.Complete);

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
    const { fixture, box, drawing } = await render({});
    const shown = await drawing(DeferBlockState.Complete);
    shown.datePicked.emit('2026-12-12');
    await fixture.whenStable();
    expect(box()).not.toBeNull();

    fixture.componentRef.setInput('chart', { ...chart, weight: [chart.weight[0], chart.weight[2]] });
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
    const { element, periods } = await render({});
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
    const { tableRows } = await render({ chart: { ...empty, waist: chart.waist } });

    expect(tableRows()).toEqual([['Waist', 'Dec 15', '86.5 cm', '0.0%']]);
  });

  // Task 73, AC-13: the legend doesn't move with the period.
  it('says so when the period has nothing, and keeps the switch and the legend', async () => {
    const { element, text, legend } = await render({ chart: empty });

    expect(text()).toContain('Nothing in this period.');
    expect(element.querySelectorAll('input[type="radio"]')).toHaveLength(3);
    expect(legend()).toEqual(['Weight', 'Chest', 'Arm', 'Waist', 'Leg']);
  });

  it('says what will appear when there are no entries at all, without the switch', async () => {
    const { element, text } = await render({ chart: empty, hasEntries: false });

    expect(text()).toContain('Add a weight or measures, and this chart will show how they change.');
    expect(text()).not.toContain('Nothing in this period.');
    expect(element.querySelectorAll('input[type="radio"]')).toHaveLength(0);
  });

  // Task 88, AC-18
  it.each([
    ['with its lines', {}],
    ['with an empty period', { chart: empty }],
    ["when its points couldn't be loaded", { failed: true, chart: null }],
    ['while they load', { loading: true, chart: null }],
  ])('has the button for the last added measures %s', async (_, inputs) => {
    const { clickButton, listsOpened } = await render(inputs);

    await clickButton('Last added measures');
    expect(listsOpened()).toBe(1);
  });

  // Task 88, AC-18 and AC-19
  it('has the button, and the focus on it, only once there are measures', async () => {
    const { fixture, entriesButton } = await render({});
    expect(fixture.componentInstance.focusEntriesButton()).toBe(true);
    expect(document.activeElement).toBe(entriesButton());

    fixture.componentRef.setInput('hasMeasures', false);
    await fixture.whenStable();
    expect(entriesButton()).toBeNull();
    expect(fixture.componentInstance.focusEntriesButton()).toBe(false);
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
    const { alert, clickButton, drawing, legend } = await render({});
    await drawing(DeferBlockState.Error);

    expect(alert()).toBe("Couldn't draw the chart.");
    expect(legend()).toHaveLength(5);
    await clickButton('Reload the page');
    expect(reloadPageSpy).toHaveBeenCalledOnce();
  });

  // AC-21
  it('gives screen readers a table of every point, in the language on screen', async () => {
    const { fixture, tableRows, element } = await render({});

    expect(element.querySelector('caption')?.textContent?.trim()).toBe('Every point of the chart');
    expect(tableRows()).toHaveLength(6);
    expect(tableRows().slice(2)).toEqual([
      ['Weight', 'This week', '81.6 kg', '-1.7%'],
      ['Arm', 'Dec 30, 2025', '35 cm', '0.0%'],
      ['Arm', 'Dec 5', '36 cm', '+2.9%'],
      ['Waist', 'Dec 15', '86.5 cm', '0.0%'],
    ]);

    await TestBed.inject(LanguageService).use('pl');
    await fixture.whenStable();
    expect(tableRows().slice(2)).toEqual([
      ['Waga', 'Ten tydzień', '81,6 kg', '-1,7%'],
      ['Ramię', '30 gru 2025', '35 cm', '0,0%'],
      ['Ramię', '5 gru', '36 cm', '+2,9%'],
      ['Talia', '15 gru', '86,5 cm', '0,0%'],
    ]);
  });
});
