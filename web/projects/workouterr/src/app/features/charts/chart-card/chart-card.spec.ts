import { DeferBlockState, TestBed } from '@angular/core/testing';
import { LanguageService } from '../../../core/i18n/language';
import { configurePageTests } from '../../../core/testing/page.testing';
import type { ChartPoint, ChartTrend } from '../chart-line';
import { weightScale } from '../chart-format';
import { FakeLinesChart, filterSelect, optionsOf, pickYear, useFakeLinesChart, yearSelect } from '../charts.testing';
import { lineLooks, trendLook } from '../line-looks';
import { ChartCard } from './chart-card';

const point = (date: string, changePercent: number) => ({ date, value: 83 + changePercent, changePercent });
const chart = { weight: [point('2026-12-05', 0), point('2026-12-12', -0.7), point('2026-12-19', -1.7)] };

// Its ends at dates without a point, so that they would show anywhere they are taken for points.
const trend: ChartTrend = {
  label: 'Trend',
  look: trendLook(lineLooks.circle),
  from: { date: '2026-12-04', height: 83.1 },
  to: { date: '2026-12-20', height: 81.5 },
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
      scale: weightScale,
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
    expect(legend()).toEqual(['weight', 'chest', 'Trend']);
    expect(element.querySelector('li:last-child svg path')?.getAttribute('stroke-dasharray')).toBe('5 3.5');
    expect(hidden().firstElementChild?.textContent?.trim()).toBe(trend.sentence);
    expect(tableDates()).toEqual(['2026-12-05', '2026-12-12', '2026-12-19']);
    await tap('2026-12-19');
    expect(element.querySelectorAll('[data-testid="chart-box"] [data-row]')).toHaveLength(1);
    expect(element.querySelector('[data-testid="chart-box"]')?.textContent).not.toContain('Trend');

    await setInput('trend', null);
    expect(drawing.trend()).toBeNull();
    expect(legend()).toEqual(['weight', 'chest']);
    expect(hidden().firstElementChild?.tagName).toBe('TABLE');
  });

  // Task 130, AC-9
  it('names several trends last, in their order, each with its own sentence', async () => {
    const autumn = {
      ...trend,
      id: 'chest',
      label: 'Trend: chest',
      look: trendLook(lineLooks.square),
      sentence: 'Chest.',
    };
    const trends = [{ ...trend, id: 'weight', label: 'Trend: weight', sentence: 'Weight.' }, autumn];
    const { fixture, drawing } = await render({ trend: trends });
    const element = fixture.nativeElement as HTMLElement;
    const texts = (selector: string) => [...element.querySelectorAll(selector)].map((part) => part.textContent?.trim());

    expect(drawing.trend()).toBe(trends);
    expect(texts('li')).toEqual(['Weight', 'Trend: weight', 'Trend: chest']);
    expect(texts('.sr-only p')).toEqual(['Weight.', 'Chest.']);
  });

  // Task 130, AC-11 and AC-12
  it('has the select of a filter before the periods, tells what was picked, and closes the box', async () => {
    const without = await render({ years: [2026] });
    expect(await filterSelect(without.fixture)).toBeNull();

    const options = [
      { value: null, label: 'All plans' },
      { value: 'winter', label: 'Winter' },
    ];
    const filter = { label: 'Training plan', options, value: null };
    const { fixture, tap, marked, setInput } = await render({ years: [2026], filter });
    const picked: unknown[] = [];
    fixture.componentInstance.filterPicked.subscribe((value) => picked.push(value));
    const controls = (fixture.nativeElement as HTMLElement).querySelectorAll('[role="combobox"], [role="radiogroup"]');
    expect([...controls].map((control) => control.getAttribute('aria-label'))).toEqual([
      'Training plan',
      'Period',
      'Year',
    ]);
    const select = (await filterSelect(fixture))!;
    expect(await select.getValueText()).toBe('All plans');
    expect(await optionsOf(select)).toEqual(['All plans', 'Winter']);

    await tap('2026-12-05');
    await select.selectOption({ text: 'Winter' });
    expect(marked()).toEqual([null, null]);
    await setInput('filter', { ...filter, value: 'winter' });
    expect(await select.getValueText()).toBe('Winter');
    await select.selectOption({ text: 'All plans' });
    expect(picked).toEqual(['winter', null]);
  });

  // Task 103, AC-10 and AC-12
  it("has a point's detail on a line of its own, after its date, and in a column of its own", async () => {
    const { fixture, tap, setInput } = await render({
      chart: { weight: [point('2026-12-05', 0)], waist: [point('2026-12-12', -0.7)] },
      lines: ['weight', 'waist'].map((id) => ({ id, label: id, width: 2, ...lineLooks.circle })),
      describePoint: (id: string, { date }: ChartPoint) => ({ value: '83 kg', date, detail: `of ${id}` }),
    });
    const element = fixture.nativeElement as HTMLElement;
    const clean = (text: string | null) => text?.replace(/\s+/g, ' ').trim();
    const rows = () => [...element.querySelectorAll('[data-testid="chart-box"] [data-row]')];
    const secondLines = () => rows().map((row) => clean(row.querySelector('[data-detail-line]')?.textContent ?? null));
    const headings = () => [...element.querySelectorAll('thead th')].map((heading) => clean(heading.textContent));
    const cells = () =>
      [...element.querySelectorAll('tbody tr')].map((row) =>
        [...row.querySelectorAll('th, td')].map((cell) => clean(cell.textContent)),
      );

    await tap('2026-12-12');
    expect(secondLines()).toEqual(['2026-12-05 · of weight', 'of waist']);
    // Once each: the date moves to the second line.
    expect(rows().map((row) => row.querySelectorAll('[data-part="date"]').length)).toEqual([1, 0]);
    expect(headings()).toEqual(['Line', 'Date', 'Value', 'Change']);

    await setInput('texts', {
      title: 'Changes',
      subtitle: '',
      lineColumn: 'Line',
      detailColumn: 'Made of',
      valueColumn: 'Weight',
    });
    expect(headings()).toEqual(['Line', 'Date', 'Made of', 'Weight', 'Change']);
    expect(cells()[0]).toEqual(['weight', '2026-12-05', 'of weight', '83 kg', '0.0%']);

    // A point without one: its date is under the name, as on a chart without details, and its cell has a dash.
    await setInput('describePoint', (_id: string, { date }: ChartPoint) => ({ value: '83 kg', date }));
    expect(secondLines()).toEqual([undefined, undefined]);
    expect(rows()[0].querySelector('[data-part="date"]')?.textContent).toBe('2026-12-05');
    expect(cells()[0]).toEqual(['weight', '2026-12-05', '–', '83 kg', '0.0%']);
  });

  // Task 106, AC-16 and AC-17
  it('has a total between the title and the switch, as a term and its value, only for a page that gives one', async () => {
    const { fixture, setInput } = await render();
    const element = fixture.nativeElement as HTMLElement;
    const place = () => element.querySelector('[data-testid="chart-total"]');
    expect(place()).toBeNull();

    await setInput('total', { label: 'All of it', text: '1,234.5 km' });
    const list = place()!.querySelector('dl')!;
    expect([...list.querySelectorAll('dt, dd')].map((part) => [part.tagName, part.textContent?.trim()])).toEqual([
      ['DT', 'All of it'],
      ['DD', '1,234.5 km'],
    ]);
  });

  // Task 108, AC-10: the grid places them, so only the order in the page is what screen readers follow.
  it('keeps the title, the subtitle, the total, the switch and the select in this order', async () => {
    const { fixture } = await render({
      texts: { title: 'Changes', subtitle: 'Each week', lineColumn: 'Line' },
      total: { label: 'All of it', text: '5 km' },
      years: [2025, 2026],
    });
    const element = fixture.nativeElement as HTMLElement;
    const header = element.querySelector('[data-testid="chart-total"]')!.parentElement!;
    const inOrder = [...header.querySelectorAll('h2, p, dl, [role="radiogroup"], [role="combobox"]')];
    expect(inOrder.map((part) => part.getAttribute('role') ?? part.tagName)).toEqual([
      'H2',
      'P',
      'DL',
      'radiogroup',
      'combobox',
    ]);
  });

  // Task 108, AC-11
  it('has a grid for a header only with a total', async () => {
    const { fixture, setInput } = await render({ years: [2025, 2026] });
    const element = fixture.nativeElement as HTMLElement;
    const gridClasses = () =>
      [...element.querySelectorAll('rad-card *')]
        .flatMap((part) => [...part.classList])
        .filter((name) => /(^|:)(grid|col|row)(-|$)|@container|@min-/.test(name));
    expect(gridClasses()).toEqual([]);

    await setInput('total', { label: 'All of it', text: '5 km' });
    expect(gridClasses()).toContain('grid');
  });

  // Task 106, AC-13 and AC-15: the place stays, so the switch doesn't move.
  it('keeps the place of a total that is not there now, and says none when loading failed', async () => {
    const { fixture, setInput } = await render({ total: { label: 'All of it', text: null } });
    const element = fixture.nativeElement as HTMLElement;
    const place = () => element.querySelector('[data-testid="chart-total"]');
    expect(place()?.textContent?.trim()).toBe('');
    expect(element.querySelector('dl')).toBeNull();

    await setInput('total', { label: 'All of it', text: '5 km' });
    expect(place()?.textContent).toContain('5 km');
    await setInput('failed', true);
    expect(place()?.textContent?.trim()).toBe('');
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
