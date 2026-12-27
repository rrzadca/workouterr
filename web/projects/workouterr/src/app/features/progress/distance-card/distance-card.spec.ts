import { HttpTestingController } from '@angular/common/http/testing';
import { DeferBlockState, TestBed } from '@angular/core/testing';
import type { DistanceChartResponse, DistanceStep } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { configurePageTests, screenOf } from '../../../core/testing/page.testing';
import { FakeLinesChart, markersByLine, pickYear, useFakeLinesChart, yearSelect } from '../../charts/charts.testing';
import { barLook, lineLooks } from '../../charts/line-looks';
import { DistanceCard } from './distance-card';

const line = (sportType: string, ...points: [string, number][]) => ({
  sportType,
  points: points.map(([date, kilometers]) => ({ date, kilometers })),
});
const answer = (step: DistanceStep, ...lines: ReturnType<typeof line>[]): DistanceChartResponse => ({ step, lines });
// Today is Thursday 17 December 2026: the weeks of November 30, December 7 and this one.
const rides = answer(
  'WEEK',
  line('VirtualRide', ['2026-11-30', 0], ['2026-12-07', 20.5], ['2026-12-14', 0]),
  line('GravelRide'),
  line('Ride', ['2026-11-30', 78.4], ['2026-12-07', 0], ['2026-12-14', 64]),
);
const ridesByMonth = answer('MONTH', line('Ride', ['2026-11-01', 210.3], ['2026-12-01', 1240]));

// As the API adds them up: from exact metres, so not always the sum of the lines.
const ridesWithTotals: DistanceChartResponse = {
  ...rides,
  totals: [
    { date: '2026-11-30', kilometers: 78.4 },
    { date: '2026-12-07', kilometers: 20.6 },
    { date: '2026-12-14', kilometers: 64 },
  ],
};

// The label and the number in the header; null without a total.
function totalIn(element: HTMLElement) {
  const parts = [...element.querySelectorAll('[data-testid="chart-total"] :is(dt, dd)')];
  return parts.length === 0 ? null : parts.map((part) => part.textContent?.replace(/\s+/g, ' ').trim());
}

describe('DistanceCard', () => {
  let httpTesting: HttpTestingController;

  beforeEach(async () => {
    configurePageTests();
    await useFakeLinesChart();
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    vi.useRealTimers();
  });

  const expectChart = (chart = 'bike', period = 'ONE_YEAR') =>
    httpTesting.expectOne(`/api/progress/distances/${chart}?today=2026-12-17&period=${period}`);

  async function render(response: DistanceChartResponse, chartName: 'bike' | 'onFoot' = 'bike') {
    const fixture = TestBed.createComponent(DistanceCard);
    fixture.componentRef.setInput('chartName', chartName);
    fixture.componentRef.setInput('today', Date.UTC(2026, 11, 17));
    fixture.componentRef.setInput('years', [2024, 2025, 2026]);
    fixture.detectChanges();
    expectChart(chartName === 'bike' ? 'bike' : 'on-foot').flush(response);
    const screen = screenOf(fixture);
    await screen.settle();
    const element = fixture.nativeElement as HTMLElement;
    const clean = (text: string | null | undefined) => text?.replace(/\s+/g, ' ').trim();
    const cells = (selector: string, cell: string) =>
      [...element.querySelectorAll(selector)].map((row) =>
        [...row.querySelectorAll(cell)].map((part) => clean(part.textContent)),
      );
    return {
      ...screen,
      fixture,
      element,
      text: () => clean(element.textContent),
      title: () => clean(element.querySelector('h2')?.textContent),
      total: () => totalIn(element),
      legend: () => [...element.querySelectorAll('li')].map((item) => clean(item.textContent)),
      markers: () => [...element.querySelectorAll('li svg path')].map((path) => path.getAttribute('d')),
      box() {
        const box = element.querySelector('app-lines-chart [data-testid="chart-box"]');
        return (
          box && {
            heading: clean(box.querySelector('[data-part="heading"]')?.textContent),
            rows: cells('[data-testid="chart-box"] [data-row]', '[data-part]'),
          }
        );
      },
      tableRows: () => cells('tbody tr', 'th, td'),
      periods: () => [...element.querySelectorAll<HTMLInputElement>('input[type="radio"]')],
      async draw() {
        await (await fixture.getDeferBlocks())[0].render(DeferBlockState.Complete);
        await fixture.whenStable();
        return fixture.debugElement.query((node) => node.componentInstance instanceof FakeLinesChart)
          .componentInstance as FakeLinesChart;
      },
      async tap(drawing: FakeLinesChart, date: string) {
        drawing.datePicked.emit(date);
        await fixture.whenStable();
      },
    };
  }

  // AC-13
  it('has a line for every kind of ride, always in the same look, one without a distance in the period too', async () => {
    const { title, legend, markers, draw } = await render(rides);

    expect(title()).toBe('Bike distances');
    expect(legend()).toEqual(['Ride', 'Gravel Ride', 'Virtual Ride']);
    const { circle, square, pin } = lineLooks;
    expect(markers()).toEqual([circle.marker, square.marker, pin.marker]);
    const drawing = await draw();
    expect(drawing.lines()!.map(({ id, token }) => [id, token])).toEqual([
      ['Ride', '--chart-blue'],
      ['GravelRide', '--chart-orange'],
      ['VirtualRide', '--chart-pin'],
    ]);
  });

  // AC-13; task 109, AC-2 and AC-5
  it('has all six kinds of rides, and the walks, hikes and runs, in the order of the legend', async () => {
    const all = ['EBikeRide', 'VirtualRide', 'EMountainBikeRide', 'MountainBikeRide', 'GravelRide', 'Ride'];
    const bike = await render(answer('WEEK', ...all.map((sport) => line(sport, ['2026-12-14', 1]))));
    expect(bike.legend()).toEqual([
      'Ride',
      'Gravel Ride',
      'Mountain Bike Ride',
      'E-Mountain Bike Ride',
      'Virtual Ride',
      'E-Bike Ride',
    ]);
    expect(bike.markers()).toEqual(Object.values(lineLooks).map(({ marker }) => marker));
    expect((await bike.draw()).lines()!.map(({ id, token, colourClass }) => [id, token, colourClass])).toEqual([
      ['Ride', '--chart-blue', 'text-chart-blue'],
      ['GravelRide', '--chart-orange', 'text-chart-orange'],
      ['MountainBikeRide', '--chart-red', 'text-chart-red'],
      ['EMountainBikeRide', '--chart-triangle', 'text-chart-triangle'],
      ['VirtualRide', '--chart-pin', 'text-chart-pin'],
      ['EBikeRide', '--chart-star', 'text-chart-star'],
    ]);

    const onFoot = await render(
      answer('WEEK', ...['Run', 'Walk', 'Hike'].map((sport) => line(sport, ['2026-12-14', 1]))),
      'onFoot',
    );
    expect(onFoot.title()).toBe('Walking and running distances');
    expect(onFoot.legend()).toEqual(['Walk', 'Hike', 'Run']);
    const { circle, square, triangle } = lineLooks;
    expect((await onFoot.draw()).lines()!.map(({ id, token, marker }) => [id, token, marker])).toEqual([
      ['Walk', '--chart-circle', circle.marker],
      ['Hike', '--chart-square', square.marker],
      ['Run', '--chart-triangle', triangle.marker],
    ]);
  });

  // Task 109, AC-3
  it("has each ride's colour and marker of the legend in the box", async () => {
    const all = ['Ride', 'GravelRide', 'MountainBikeRide', 'EMountainBikeRide', 'VirtualRide', 'EBikeRide'];
    const { element, draw, tap } = await render(answer('WEEK', ...all.map((sport) => line(sport, ['2026-12-14', 1]))));
    await tap(await draw(), '2026-12-14');

    const legend = markersByLine(element, 'li');
    expect(Object.values(legend).map(({ colourClass }) => colourClass)).toEqual(
      ['blue', 'orange', 'red', 'triangle', 'pin', 'star'].map((colour) => `text-chart-${colour}`),
    );
    expect(markersByLine(element, '[data-testid="chart-box"] [data-row]')).toEqual(legend);
  });

  // AC-13: a line the API learnt after this build.
  it('leaves out a line it does not know', async () => {
    const { legend, tableRows, draw } = await render(
      answer('WEEK', line('Unicycle', ['2026-12-07', 900]), line('Ride', ['2026-12-14', 5])),
    );

    expect(legend()).toEqual(['Ride']);
    expect(tableRows()).toHaveLength(1);
    expect(Object.keys((await draw()).chart()!)).toEqual(['Ride']);
  });

  // AC-14
  it("shows a tapped week's distances, 0 too, without a change", async () => {
    const { box, draw, tap } = await render(rides);
    const drawing = await draw();
    expect(box()).toBeNull();

    await tap(drawing, '2026-12-07');
    expect(box()).toEqual({
      heading: 'Dec 7 – 13',
      rows: [
        ['Ride', '0 km'],
        ['Virtual Ride', '20.5 km'],
      ],
    });

    await tap(drawing, '2026-12-14');
    expect(box()).toEqual({
      heading: 'This week',
      rows: [
        ['Ride', '64 km'],
        ['Virtual Ride', '0 km'],
      ],
    });

    await tap(drawing, '2026-12-14');
    expect(box()).toBeNull();
  });

  // AC-14; opens on 1 year since task 78 (AC-26)
  it('closes the box for another period, and names months as months until its weeks come', async () => {
    const { box, draw, tap, periods, untilAsked, settle, tableRows } = await render(ridesByMonth);
    const drawing = await draw();
    expect(drawing.scale()!.pointSpan).toBe('month');
    await tap(drawing, '2026-12-01');
    expect(box()).toEqual({ heading: 'This month', rows: [['Ride', '1240 km']] });
    await tap(drawing, '2026-11-01');
    expect(box()).toEqual({ heading: 'November 2026', rows: [['Ride', '210.3 km']] });
    expect(periods().map((period) => period.checked)).toEqual([false, true]);

    periods()[0].click();
    await untilAsked();
    expect(box()).toBeNull();
    expect(tableRows()[0]).toEqual(['Ride', 'November 2026', '210.3 km']);
    expect(drawing.scale()!.pointSpan).toBe('month');

    expectChart('bike', 'THREE_MONTHS').flush(rides);
    await settle();
    expect(drawing.scale()!.pointSpan).toBe('week');
    expect(tableRows()[0]).toEqual(['Ride', 'Nov 30 – Dec 6', '78.4 km']);
  });

  // Task 92, AC-16 to AC-18
  it.each([
    { chartName: 'bike', chart: 'bike', sport: 'Ride', legendNames: ['Ride'] },
    { chartName: 'onFoot', chart: 'on-foot', sport: 'Walk', legendNames: ['Walk'] },
  ] as const)(
    'asks for a picked year on the $chartName chart, and stays when it is empty',
    async ({ chartName, chart, sport, legendNames }) => {
      const { fixture, periods, text, legend, tableRows, settle } = await render(
        answer('MONTH', line(sport, ['2026-12-01', 12])),
        chartName,
      );
      const expectYear = (year: number) =>
        httpTesting.expectOne(`/api/progress/distances/${chart}?today=2026-12-17&year=${year}`);

      await pickYear(fixture, '2025');
      expect(periods().map((period) => period.checked)).toEqual([false, false]);
      expectYear(2025).flush(answer('MONTH', line(sport, ['2025-11-01', 0], ['2025-12-01', 7.5])));
      await settle();
      expect(tableRows()).toEqual([
        [legendNames[0], 'November 2025', '0 km'],
        [legendNames[0], 'December 2025', '7.5 km'],
      ]);

      await pickYear(fixture, '2024');
      expectYear(2024).flush(answer('MONTH', line(sport)));
      await settle();
      expect(text()).toContain('Nothing in 2024.');
      expect(legend()).toEqual([...legendNames]);
      expect(await (await yearSelect(fixture))!.getValueText()).toBe('2024');

      await pickYear(fixture, 'Year');
      expectChart(chart).flush(answer('MONTH', line(sport, ['2026-12-01', 12])));
      await settle();
      expect(tableRows()).toHaveLength(1);
      expect(periods().map((period) => period.checked)).toEqual([false, true]);
    },
  );

  // Task 76, AC-7
  it('has the total of all rides as bars behind the lines, first in the legend, the box and the table', async () => {
    const { legend, markers, box, tableRows, draw, tap, fixture } = await render(ridesWithTotals);

    expect(legend()).toEqual(['All rides', 'Ride', 'Gravel Ride', 'Virtual Ride']);
    expect(markers()[0]).toBe(barLook.marker);
    const drawing = await draw();
    expect(drawing.lines()!.map(({ label, isBars }) => [label, !!isBars])).toEqual([
      ['All rides', true],
      ['Ride', false],
      ['Gravel Ride', false],
      ['Virtual Ride', false],
    ]);
    await tap(drawing, '2026-12-07');
    expect(box()!.rows).toEqual([
      ['All rides', '20.6 km'],
      ['Ride', '0 km'],
      ['Virtual Ride', '20.5 km'],
    ]);
    expect(tableRows().slice(0, 4)).toEqual([
      ['All rides', 'Nov 30 – Dec 6', '78.4 km'],
      ['All rides', 'Dec 7 – 13', '20.6 km'],
      ['All rides', 'This week', '64 km'],
      ['Ride', 'Nov 30 – Dec 6', '78.4 km'],
    ]);

    await TestBed.inject(LanguageService).use('pl');
    await fixture.whenStable();
    expect(legend()[0]).toBe('Wszystkie jazdy');
  });

  // Task 76, AC-7: null as the API sends it, and left out by one from before the totals.
  it.each([
    { chartName: 'onFoot', response: { ...answer('WEEK', line('Walk', ['2026-12-14', 3])), totals: null } },
    { chartName: 'bike', response: answer('WEEK', line('Ride', ['2026-12-14', 3])) },
  ] as const)('has no bars on the $chartName chart without totals', async ({ chartName, response }) => {
    const { legend, tableRows, draw } = await render(response, chartName);

    expect(legend()).toHaveLength(1);
    expect(tableRows()).toHaveLength(1);
    expect((await draw()).lines()!.some(({ isBars }) => isBars)).toBe(false);
  });

  // Task 76, AC-7
  it('keeps "All rides" in the legend of a period without any', async () => {
    const { text, legend } = await render({ ...answer('WEEK', line('Ride')), totals: [] });

    expect(text()).toContain('Nothing in this period.');
    expect(legend()).toEqual(['All rides', 'Ride']);
  });

  // Task 106, AC-11
  it('has the total of the days shown in the header, in the language on screen', async () => {
    const { element, fixture, total } = await render({ ...ridesByMonth, totalKilometers: 1234.5 });

    expect(total()).toEqual(['All rides', '1,234.5 km']);
    const [title, number, periodSwitch] = ['h2', 'dd', '[role="radiogroup"]'].map((part) =>
      element.querySelector(part)!,
    );
    expect(title.compareDocumentPosition(number)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(number.compareDocumentPosition(periodSwitch)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    await TestBed.inject(LanguageService).use('pl');
    await fixture.whenStable();
    expect(total()).toEqual(['Wszystkie jazdy', '1234,5 km']);
  });

  // Task 106, AC-11
  it('separates the thousands of a total of five digits in Polish too', async () => {
    const { fixture, total } = await render({ ...ridesByMonth, totalKilometers: 12_345.6 });
    expect(total()).toEqual(['All rides', '12,345.6 km']);

    await TestBed.inject(LanguageService).use('pl');
    await fixture.whenStable();
    expect(total()).toEqual(['Wszystkie jazdy', '12 345,6 km']);
  });

  // Task 106, AC-12 and AC-13
  it('changes the total with the bars, once another period or year has come, and has none without a ride', async () => {
    const { fixture, periods, total, text, untilAsked, settle } = await render({
      ...ridesByMonth,
      totalKilometers: 1450.3,
    });
    const expectYear = (year: number) =>
      httpTesting.expectOne(`/api/progress/distances/bike?today=2026-12-17&year=${year}`);

    periods()[0].click();
    await untilAsked();
    expect(total()).toEqual(['All rides', '1,450.3 km']);
    expectChart('bike', 'THREE_MONTHS').flush({ ...ridesWithTotals, totalKilometers: 162.9 });
    await settle();
    expect(total()).toEqual(['All rides', '162.9 km']);

    await pickYear(fixture, '2025');
    expect(total()).toEqual(['All rides', '162.9 km']);
    expectYear(2025).flush({ ...answer('MONTH', line('Ride', ['2025-12-01', 7.5])), totalKilometers: 7.5 });
    await settle();
    expect(total()).toEqual(['All rides', '7.5 km']);

    await pickYear(fixture, '2024');
    expect(total()).toEqual(['All rides', '7.5 km']);
    expectYear(2024).flush({ ...answer('MONTH', line('Ride')), totals: [], totalKilometers: null });
    await settle();
    expect(text()).toContain('Nothing in 2024.');
    expect(total()).toBeNull();

    await pickYear(fixture, 'Year');
    expect(total()).toBeNull();
    expectChart('bike', 'THREE_MONTHS').flush({ ...ridesWithTotals, totalKilometers: 162.9 });
    await settle();
    expect(total()).toEqual(['All rides', '162.9 km']);
  });

  // Task 106, AC-14: left out by an API from before it.
  it.each([
    ['null', { totalKilometers: null }],
    ['not in the answer', {}],
  ])('draws the lines and the bars without a total that is %s', async (_, field) => {
    const { total, legend, tableRows } = await render({ ...ridesWithTotals, ...field });

    expect(total()).toBeNull();
    expect(legend()).toEqual(['All rides', 'Ride', 'Gravel Ride', 'Virtual Ride']);
    expect(tableRows()[0]).toEqual(['All rides', 'Nov 30 – Dec 6', '78.4 km']);
  });

  // Task 106, AC-15
  it('has no total before the first answer, nor when loading fails', async () => {
    const fixture = TestBed.createComponent(DistanceCard);
    fixture.componentRef.setInput('chartName', 'bike');
    fixture.componentRef.setInput('today', Date.UTC(2026, 11, 17));
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const { settle, untilAsked } = screenOf(fixture);
    expect(element.querySelector('h2')).not.toBeNull();
    expect(totalIn(element)).toBeNull();

    const failure = { status: 500, statusText: 'Server Error' };
    expectChart().flush(null, failure);
    await settle();
    expect(element.querySelector('[role="alert"]')).not.toBeNull();
    expect(totalIn(element)).toBeNull();

    element.querySelector<HTMLElement>('rad-button button, button')!.click();
    await untilAsked();
    expectChart().flush({ ...ridesByMonth, totalKilometers: 1450.3 });
    await settle();
    expect(totalIn(element)).toEqual(['All rides', '1,450.3 km']);

    element.querySelector<HTMLInputElement>('input[type="radio"]')!.click();
    await untilAsked();
    expectChart('bike', 'THREE_MONTHS').flush(null, failure);
    await settle();
    expect(element.querySelector('[role="alert"]')).not.toBeNull();
    expect(totalIn(element)).toBeNull();
  });

  // Task 106, AC-17: not even a place for one, whatever the answer holds.
  it('has no total of the walks and runs', async () => {
    const { element } = await render(
      { ...answer('WEEK', line('Walk', ['2026-12-14', 3])), totalKilometers: 3 },
      'onFoot',
    );

    expect(element.querySelector('[data-testid="chart-total"]')).toBeNull();
  });

  // AC-16
  it('shows one line with one point', async () => {
    const { legend, tableRows } = await render(answer('WEEK', line('Ride', ['2026-12-14', 0.1])));

    expect(legend()).toEqual(['Ride']);
    expect(tableRows()).toEqual([['Ride', 'This week', '0.1 km']]);
  });

  // AC-16
  it('says so when the period has nothing, with the switch and the legend', async () => {
    const { text, legend, periods } = await render(answer('WEEK', line('Ride')));

    expect(text()).toContain('Nothing in this period.');
    expect(legend()).toEqual(['Ride']);
    expect(periods()).toHaveLength(2);
  });

  // AC-16
  it("isn't there without any of its sports", async () => {
    for (const response of [answer('WEEK'), answer('WEEK', line('Unicycle', ['2026-12-14', 5]))]) {
      const { element } = await render(response);

      expect(element.children).toHaveLength(0);
      expect(element.classList).toContain('contents');
    }
  });

  // AC-18
  it('gives screen readers a table of every point, without a change, in the language on screen', async () => {
    const { element, fixture, tableRows, legend } = await render(rides);

    expect([...element.querySelectorAll('thead th')].map((heading) => heading.textContent?.trim())).toEqual([
      'Sport',
      'Date',
      'Value',
    ]);
    expect(tableRows()).toEqual([
      ['Ride', 'Nov 30 – Dec 6', '78.4 km'],
      ['Ride', 'Dec 7 – 13', '0 km'],
      ['Ride', 'This week', '64 km'],
      ['Virtual Ride', 'Nov 30 – Dec 6', '0 km'],
      ['Virtual Ride', 'Dec 7 – 13', '20.5 km'],
      ['Virtual Ride', 'This week', '0 km'],
    ]);

    await TestBed.inject(LanguageService).use('pl');
    await fixture.whenStable();
    expect(legend()).toEqual(['Jazda', 'Jazda gravelowa', 'Jazda wirtualna']);
    expect(tableRows()[0]).toEqual(['Jazda', '30 lis–6 gru', '78,4 km']);
    expect(tableRows()[2]).toEqual(['Jazda', 'Ten tydzień', '64 km']);
  });
});
