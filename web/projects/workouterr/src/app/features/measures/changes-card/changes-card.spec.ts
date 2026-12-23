import { Component, input, output } from '@angular/core';
import { DeferBlockBehavior, DeferBlockState, TestBed } from '@angular/core/testing';
import type { BodyChartPeriod, BodyChartResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { reloadPage } from '../../../layout/new-version-dialog/reload-page';
import { ChangesChart } from '../changes-chart/changes-chart';
import { configureMeasuresTests, screenOf } from '../measures.testing';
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

// Stands in for the drawing, which has its own spec.
@Component({ selector: 'app-changes-chart', template: '' })
class FakeChangesChart {
  readonly chart = input<BodyChartResponse>();
  readonly markedDate = input<string | null>();
  readonly language = input<string>();
  readonly datePicked = output<string>();
}

describe('ChangesCard', () => {
  let reloadPageSpy: ReturnType<typeof vi.fn<() => void>>;

  beforeEach(async () => {
    configureMeasuresTests();
    reloadPageSpy = vi.fn<() => void>();
    TestBed.configureTestingModule({
      deferBlockBehavior: DeferBlockBehavior.Manual,
      providers: [{ provide: reloadPage, useValue: reloadPageSpy }],
    });
    TestBed.overrideComponent(ChangesCard, {
      remove: { imports: [ChangesChart] },
      add: { imports: [FakeChangesChart] },
    });
    // A component with a deferred block is overridden asynchronously.
    await TestBed.compileComponents();
  });

  afterEach(() => vi.useRealTimers());

  async function render(inputs: Partial<{ chart: BodyChartResponse | null; failed: boolean; hasEntries: boolean }>) {
    const fixture = TestBed.createComponent(ChangesCard);
    const periods: BodyChartPeriod[] = [];
    let retries = 0;
    const all = {
      chart,
      failed: false,
      loading: false,
      hasEntries: true,
      period: 'THREE_MONTHS',
      today: Date.UTC(2026, 11, 17),
      ...inputs,
    };
    for (const [name, value] of Object.entries(all)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.componentInstance.periodPicked.subscribe((period) => periods.push(period));
    fixture.componentInstance.retry.subscribe(() => retries++);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const cells = (selector: string, cell: string) =>
      [...element.querySelectorAll(selector)].map((row) =>
        [...row.querySelectorAll(cell)].map((part) => part.textContent?.replace(/\s+/g, ' ').trim()),
      );
    const drawing = async (state: DeferBlockState) => {
      await (await fixture.getDeferBlocks())[0].render(state);
      await fixture.whenStable();
      return fixture.debugElement.query((node) => node.componentInstance instanceof FakeChangesChart)
        ?.componentInstance as FakeChangesChart;
    };
    return {
      ...screenOf(fixture),
      fixture,
      element,
      periods,
      retries: () => retries,
      text: () => element.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      rows: () => cells('li', '[data-part]'),
      tableRows: () => cells('tbody tr', 'th, td'),
      drawing,
    };
  }

  // Task 72, AC-15
  it('lists the latest value, date and change of every line, with its colour and marker', async () => {
    const { element, rows, drawing } = await render({});

    expect(rows()).toEqual([
      ['Weight', 'This week', '81.6 kg', '-1.7%'],
      ['Chest', '–'],
      ['Arm', 'Dec 5', '36 cm', '+2.9%'],
      ['Waist', 'Dec 15', '86.5 cm', '0.0%'],
      ['Leg', '–'],
    ]);
    const markers = [...element.querySelectorAll('li svg')];
    expect(markers.map((marker) => /text-chart-\w+/.exec(marker.getAttribute('class')!)?.[0])).toEqual(
      ['weight', 'chest', 'arm', 'waist', 'leg'].map((name) => `text-chart-${name}`),
    );
    expect(new Set(markers.map((marker) => marker.querySelector('path')?.getAttribute('d'))).size).toBe(5);

    const shown = await drawing(DeferBlockState.Complete);
    expect(shown.chart()).toEqual(chart);
    // No vertical line until a tap.
    expect(shown.markedDate()).toBeNull();
  });

  // AC-16
  it("shows each line's last value up to a tapped date, with that value's own date", async () => {
    const { fixture, rows, drawing } = await render({});
    const shown = await drawing(DeferBlockState.Complete);

    shown.datePicked.emit('2026-12-12');
    await fixture.whenStable();

    expect(shown.markedDate()).toBe('2026-12-12');
    expect(rows()[0].map((part) => part?.replace(/\s/g, ' '))).toEqual([
      'Weight',
      expect.stringMatching(/^Dec 7\s*–\s*13$/),
      '82.4 kg',
      '-0.7%',
    ]);
    expect(rows().slice(2)).toEqual([
      ['Arm', 'Dec 5', '36 cm', '+2.9%'],
      ['Waist', '–'],
      ['Leg', '–'],
    ]);

    // The date leaves the chart with another period's points: the latest again.
    fixture.componentRef.setInput('chart', { ...empty, waist: chart.waist });
    await fixture.whenStable();
    expect(shown.markedDate()).toBeNull();
    expect(rows()[3]).toEqual(['Waist', 'Dec 15', '86.5 cm', '0.0%']);
  });

  // AC-17
  it('offers three periods and passes on the one picked', async () => {
    const { element, periods } = await render({});
    const radios = [...element.querySelectorAll<HTMLInputElement>('input[type="radio"]')];

    expect([...element.querySelectorAll('rad-form-input-radio')].map((radio) => radio.textContent?.trim())).toEqual([
      '3 months',
      '1 year',
      'All',
    ]);
    expect(radios.map((radio) => radio.checked)).toEqual([true, false, false]);
    radios[1].click();

    expect(periods).toEqual(['ONE_YEAR']);
  });

  // AC-19
  it('shows one entry as one point at 0%', async () => {
    const { rows, tableRows } = await render({ chart: { ...empty, waist: chart.waist } });

    expect(rows()[3]).toEqual(['Waist', 'Dec 15', '86.5 cm', '0.0%']);
    expect(tableRows()).toHaveLength(1);
  });

  it('says so when the period has nothing, and keeps the switch', async () => {
    const { element, text, rows } = await render({ chart: empty });

    expect(text()).toContain('Nothing in this period.');
    expect(element.querySelectorAll('input[type="radio"]')).toHaveLength(3);
    expect(rows()).toEqual([]);
  });

  it('says what will appear when there are no entries at all, without the switch', async () => {
    const { element, text } = await render({ chart: empty, hasEntries: false });

    expect(text()).toContain('Add a weight or measures, and this chart will show how they change.');
    expect(text()).not.toContain('Nothing in this period.');
    expect(element.querySelectorAll('input[type="radio"]')).toHaveLength(0);
  });

  // AC-20
  it('says so when the points could not be loaded, and asks again', async () => {
    const { alert, clickButton, retries, rows } = await render({ failed: true });

    expect(alert()).toBe("Couldn't load the chart.");
    expect(rows()).toEqual([]);
    await clickButton('Try again');
    expect(retries()).toBe(1);
  });

  it("offers a reload when the drawing's code could not be loaded, and keeps the rows", async () => {
    const { alert, clickButton, drawing, rows } = await render({});
    await drawing(DeferBlockState.Error);

    expect(alert()).toBe("Couldn't draw the chart.");
    expect(rows()).toHaveLength(5);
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
