import { DeferBlockState, TestBed } from '@angular/core/testing';
import { LanguageService } from '../../../core/i18n/language';
import { configurePageTests } from '../../../core/testing/page.testing';
import type { ChartPoint, ChartTrend } from '../chart-line';
import { changeScale } from '../chart-format';
import { FakeLinesChart, pickYear, useFakeLinesChart, yearSelect } from '../charts.testing';
import { lineLooks, trendLook } from '../line-looks';
import { ChartCard } from './chart-card';

const point = (date: string, changePercent: number) => ({ date, changePercent });
const chart = { weight: [point('2026-12-05', 0), point('2026-12-12', -0.7), point('2026-12-19', -1.7)] };

// Its ends at dates without a point, so that they would show anywhere they are taken for points.
const trend: ChartTrend = {
  label: 'Weight trend',
  look: trendLook(lineLooks.circle),
  from: { date: '2026-12-04', height: 0.1 },
  to: { date: '2026-12-20', height: -1.8 },
  sentence: 'Trend: from 83.1 kg to 81.5 kg.',
};

// The date marked on the shared card. What each page shows in it is in the specs of the pages' cards.
describe('ChartCard', () => {
  beforeEach(async () => {
    configurePageTests();
    await useFakeLinesChart();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // An input set to undefined is left out.
  async function render(overrides: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(ChartCard);
    const inputs = {
      titleId: 'title',
      texts: { title: 'Changes', subtitle: '', lineColumn: 'Line' },
      chart,
      lines: [{ id: 'weight', label: 'Weight', width: 2, ...lineLooks.circle }],
      scale: changeScale,
      describePoint: (_id: string, { date }: ChartPoint) => ({ value: '', date }),
      failed: false,
      loading: false,
      hasLines: true,
      period: 'ONE_YEAR',
      today: Date.UTC(2026, 11, 17),
    };
    for (const [name, value] of Object.entries({ ...inputs, ...overrides })) {
      if (value !== undefined) {
        fixture.componentRef.setInput(name, value);
      }
    }
    await fixture.whenStable();
    await (await fixture.getDeferBlocks())[0].render(DeferBlockState.Complete);
    await fixture.whenStable();
    const drawing = fixture.debugElement.query((node) => node.componentInstance instanceof FakeLinesChart)
      .componentInstance as FakeLinesChart;
    const element = fixture.nativeElement as HTMLElement;
    return {
      fixture,
      drawing,
      // The line's date and the box's heading, which always go together.
      marked: () => [
        drawing.markedDate(),
        element.querySelector('[data-testid="chart-box"] [data-part="heading"]')?.textContent ?? null,
      ],
      async hover(date: string | null) {
        drawing.dateHovered.emit(date);
        await fixture.whenStable();
      },
      async tap(date: string) {
        drawing.datePicked.emit(date);
        await fixture.whenStable();
      },
      radios: () => element.querySelectorAll('input[type="radio"]').length,
      checked: () =>
        [...element.querySelectorAll<HTMLInputElement>('input[type="radio"]')].map((radio) => radio.checked),
      text: () => element.textContent,
      dayRows: () =>
        [...element.querySelectorAll('[data-testid="chart-box"] [data-day-row]')].map((row) =>
          [...row.querySelectorAll('[data-part]')].map((part) => part.textContent?.trim()),
        ),
      tableDates: () => [...element.querySelectorAll('tbody td:nth-child(2)')].map((cell) => cell.textContent?.trim()),
      tableCaption: () => element.querySelector('caption')?.textContent?.trim(),
      async setInput(name: string, value: unknown) {
        fixture.componentRef.setInput(name, value);
        await fixture.whenStable();
      },
      async setLoading(loading: boolean) {
        fixture.componentRef.setInput('loading', loading);
        await fixture.whenStable();
      },
    };
  }

  // Task 79, AC-1 and AC-3
  it('marks each date a mouse is over, and none once it leaves', async () => {
    const { hover, marked } = await render();

    await hover('2026-12-05');
    expect(marked()).toEqual(['2026-12-05', 'Dec 5']);
    await hover('2026-12-12');
    await hover('2026-12-12');
    expect(marked()).toEqual(['2026-12-12', 'Dec 12']);
    await hover(null);
    expect(marked()).toEqual([null, null]);
  });

  // Task 79, AC-7
  it('lets a mouse take over the box a tap left open', async () => {
    const { tap, hover, marked } = await render();

    await tap('2026-12-05');
    expect(marked()).toEqual(['2026-12-05', 'Dec 5']);
    await hover('2026-12-12');
    expect(marked()).toEqual(['2026-12-12', 'Dec 12']);
    await hover(null);
    expect(marked()).toEqual([null, null]);
  });

  // Task 79, AC-8
  it('opens no box for a mouse while other points load, and opens it on the next move after', async () => {
    const { hover, setLoading, marked } = await render();

    await setLoading(true);
    await hover('2026-12-12');
    expect(marked()).toEqual([null, null]);
    await setLoading(false);
    expect(marked()).toEqual([null, null]);
    await hover('2026-12-12');
    expect(marked()).toEqual(['2026-12-12', 'Dec 12']);
  });

  // Task 79, AC-3 and AC-8
  it('closes the box when a mouse leaves while other points load', async () => {
    const { hover, setLoading, marked } = await render();

    await hover('2026-12-12');
    await setLoading(true);
    await hover(null);
    expect(marked()).toEqual([null, null]);
  });

  // Task 87, AC-12
  it('has the switch only with a period', async () => {
    expect((await render()).radios()).toBe(2);

    const { radios, tap, marked } = await render({ period: undefined });
    expect(radios()).toBe(0);
    await tap('2026-12-05');
    expect(marked()).toEqual(['2026-12-05', 'Dec 5']);
  });

  // Task 92, AC-15: the Measures charts give no years. Task 94, AC-7: the latest is first.
  it('has the select of the years only with years to pick from, and beside the switch', async () => {
    const without = await render();
    expect(await yearSelect(without.fixture)).toBeNull();

    const { fixture, setInput } = await render({ years: [2024, 2025, 2026] });
    const select = (await yearSelect(fixture))!;
    expect(await select.getValueText()).toBe('Year');
    await select.open();
    const options = await select.getOptions();
    expect(await Promise.all(options.map((option) => option.getText()))).toEqual(['Year', '2026', '2025', '2024']);
    await select.close();

    await setInput('period', null);
    expect(await yearSelect(fixture)).toBeNull();
  });

  // Task 92, AC-15
  it('names the select in the language on screen', async () => {
    await TestBed.inject(LanguageService).use('pl');
    const { fixture } = await render({ years: [2026] });

    expect(await (await yearSelect(fixture))!.getValueText()).toBe('Rok');
    expect((fixture.nativeElement as HTMLElement).querySelector('[role="combobox"]')?.getAttribute('aria-label')).toBe(
      'Rok',
    );
  });

  // Task 92, AC-16 and AC-17
  it('closes the box for a picked year, chooses no period meanwhile, and offers each again', async () => {
    const { fixture, tap, marked, checked, setInput } = await render({ years: [2025, 2026] });
    const picked: unknown[] = [];
    fixture.componentInstance.yearPicked.subscribe((year) => picked.push(year));
    fixture.componentInstance.periodPicked.subscribe((period) => picked.push(period));
    expect(checked()).toEqual([false, true]);

    await tap('2026-12-05');
    await pickYear(fixture, '2025');
    await setInput('year', 2025);
    expect(marked()).toEqual([null, null]);
    expect(checked()).toEqual([false, false]);

    // The period from before the year, which was never unpicked by the page.
    (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLInputElement>('input[type="radio"]')[1].click();
    await setInput('year', null);
    expect(checked()).toEqual([false, true]);
    expect(await (await yearSelect(fixture))!.getValueText()).toBe('Year');

    await setInput('year', 2026);
    await tap('2026-12-05');
    await pickYear(fixture, 'Year');
    expect(marked()).toEqual([null, null]);
    expect(picked).toEqual([2025, 'ONE_YEAR', null]);
  });

  // Task 91, AC-20 and AC-22
  it("has the page's own rows in the box, and only the dates it picks in the table", async () => {
    const { tap, dayRows, tableDates, tableCaption, setInput } = await render();
    expect(tableDates()).toEqual(['2026-12-05', '2026-12-12', '2026-12-19']);
    expect(tableCaption()).toBe('Every point of the chart');
    await tap('2026-12-12');
    expect(dayRows()).toEqual([]);

    await setInput('describeDay', (date: string) =>
      date === '2026-12-12' ? [{ text: 'Morning ride', value: '84' }] : [],
    );
    await setInput('isInTable', (date: string) => date !== '2026-12-12');
    await setInput('texts', { title: 'Changes', subtitle: '', lineColumn: 'Line', table: 'Some of the points' });
    expect(dayRows()).toEqual([['Morning ride', '84']]);
    expect(tableDates()).toEqual(['2026-12-05', '2026-12-19']);
    expect(tableCaption()).toBe('Some of the points');
    await tap('2026-12-05');
    expect(dayRows()).toEqual([]);
  });

  // Task 93, AC-15 and AC-16
  it('names a trend last in the legend and in one sentence for screen readers, and nowhere else', async () => {
    const { fixture, drawing, tap, tableDates, setInput } = await render({
      lines: ['weight', 'chest'].map((id) => ({ id, label: id, width: 2, ...lineLooks.circle })),
      trend,
    });
    const element = fixture.nativeElement as HTMLElement;
    const legend = () => [...element.querySelectorAll('li')].map((item) => item.textContent?.trim());
    const hidden = () => element.querySelector('.sr-only')!;

    expect(drawing.trend()).toBe(trend);
    expect(legend()).toEqual(['weight', 'chest', 'Weight trend']);
    expect(element.querySelector('li:last-child svg path')?.getAttribute('stroke-dasharray')).toBe('5 3.5');
    expect(hidden().firstElementChild?.textContent?.trim()).toBe(trend.sentence);
    expect(tableDates()).toEqual(['2026-12-05', '2026-12-12', '2026-12-19']);
    await tap('2026-12-19');
    expect(element.querySelectorAll('[data-testid="chart-box"] [data-row]')).toHaveLength(1);
    expect(element.querySelector('[data-testid="chart-box"]')?.textContent).not.toContain('trend');

    await setInput('trend', null);
    expect(drawing.trend()).toBeNull();
    expect(legend()).toEqual(['weight', 'chest']);
    expect(hidden().firstElementChild?.tagName).toBe('TABLE');
  });

  // Task 85, AC-6
  it("says that a period is empty, in the page's own words if it has any", async () => {
    const { setInput, text } = await render();

    await setInput('chart', { weight: [] });
    expect(text()).toContain('Nothing in this period.');

    await setInput('texts', { title: 'Changes', subtitle: '', lineColumn: 'Line', emptyPeriod: 'Nothing to draw.' });
    expect(text()).toContain('Nothing to draw.');
    expect(text()).not.toContain('Nothing in this period.');
  });
});
