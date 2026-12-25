import { HttpTestingController } from '@angular/common/http/testing';
import { DeferBlockState, TestBed } from '@angular/core/testing';
import type { FtpChartResponse, FtpPointResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { configurePageTests, screenOf } from '../../../core/testing/page.testing';
import { FakeLinesChart, useFakeLinesChart } from '../../charts/charts.testing';
import { lineLooks, trendLook } from '../../charts/line-looks';
import { FtpCard } from './ftp-card';

// Today is Thursday 17 December 2026. The first has no weighing on its date, so it isn't on the chart (task 85).
const points: FtpPointResponse[] = [
  { date: '2026-01-10', watts: 240, wattsPerKilogram: null },
  { date: '2026-03-07', watts: 250, wattsPerKilogram: 3.01 },
  { date: '2026-09-12', watts: 265, wattsPerKilogram: 3.2 },
];

const noneWithWeight = "No result in this period has a weight from the same day. Add that day's weight to see it here.";

describe('FtpCard', () => {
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

  const expectChart = (period = 'ONE_YEAR') =>
    httpTesting.expectOne(`/api/body/ftp/chart?today=2026-12-17&period=${period}`);

  async function render(answer: FtpPointResponse[] | null, trend?: FtpChartResponse['trend']) {
    const fixture = TestBed.createComponent(FtpCard);
    fixture.componentRef.setInput('today', Date.UTC(2026, 11, 17));
    fixture.componentRef.setInput('revision', 0);
    fixture.detectChanges();
    if (answer) {
      expectChart().flush({ points: answer, trend });
    } else {
      expectChart().error(new ProgressEvent('error'));
    }
    const screen = screenOf(fixture);
    await screen.settle();
    const element = fixture.nativeElement as HTMLElement;
    const clean = (text: string | null | undefined) => text?.replace(/\s+/g, ' ').trim();
    return {
      ...screen,
      fixture,
      element,
      text: () => clean(element.textContent),
      legend: () => [...element.querySelectorAll('li')].map((item) => clean(item.textContent)),
      periods: () => [...element.querySelectorAll<HTMLInputElement>('input[type="radio"]')],
      periodNames: () => [...element.querySelectorAll('rad-form-input-radio')].map((radio) => clean(radio.textContent)),
      columns: () => [...element.querySelectorAll('thead th')].map((column) => clean(column.textContent)),
      tableRows: () =>
        [...element.querySelectorAll('tbody tr')].map((row) =>
          [...row.children].map((cell) => clean(cell.textContent)),
        ),
      box: () => clean(element.querySelector('app-lines-chart [data-testid="chart-box"]')?.textContent) ?? null,
      async draw() {
        await (await fixture.getDeferBlocks())[0].render(DeferBlockState.Complete);
        await fixture.whenStable();
        return fixture.debugElement.query((node) => node.componentInstance instanceof FakeLinesChart)
          .componentInstance as FakeLinesChart;
      },
    };
  }

  // Task 78, AC-15, and task 85, AC-1, AC-4 and AC-5
  it('has one line in W/kg, of the results with one, and a tapped date with both values', async () => {
    const { draw, box, fixture, legend, columns, tableRows, text } = await render(points);

    expect(text()).toContain('The power you can hold for about an hour, per kilogram of body weight.');

    expect(legend()).toEqual(['FTP']);
    const drawing = await draw();
    expect(drawing.lines()!.map(({ id, token }) => [id, token])).toEqual([['ftp', lineLooks.star.token]]);
    expect(drawing.chart()!['ftp'].map((point) => drawing.scale()!.height(point))).toEqual([3.01, 3.2]);

    drawing.datePicked.emit('2026-09-12');
    await fixture.whenStable();
    expect(box()).toMatch(/^Sep 12 ?FTP ?265 W · 3\.20 W\/kg$/);

    expect(columns()).toEqual(['Result', 'Date', 'Value']);
    expect(tableRows()).toEqual([
      ['FTP', 'Mar 7', '250 W · 3.01 W/kg'],
      ['FTP', 'Sep 12', '265 W · 3.20 W/kg'],
    ]);
  });

  // Task 93, AC-15 and AC-17
  it('has the trend, in the colour of its line and in W/kg', async () => {
    const { draw, legend, text, fixture } = await render(points, {
      from: { date: '2026-03-07', wattsPerKilogram: 3 },
      to: { date: '2026-09-12', wattsPerKilogram: 3.21 },
    });

    expect(legend()).toEqual(['FTP', 'Trend']);
    expect((await draw()).trend()).toMatchObject({
      look: trendLook(lineLooks.star),
      from: { date: '2026-03-07', height: 3 },
      to: { date: '2026-09-12', height: 3.21 },
    });
    expect(text()).toContain('Trend: from 3.00 W/kg to 3.21 W/kg.');

    await TestBed.inject(LanguageService).use('pl');
    await fixture.whenStable();
    expect(text()).toContain('Trend: od 3,00 W/kg do 3,21 W/kg.');
  });

  // Task 93, AC-15
  it.each([
    ['a null', null],
    ['an answer without the field', undefined],
  ])('has no trend with %s', async (_, trend) => {
    const { draw, legend, text } = await render(points, trend);

    expect(legend()).toEqual(['FTP']);
    expect((await draw()).trend()).toBeNull();
    expect(text()).not.toContain('Trend');
  });

  it('writes in Polish with decimal commas', async () => {
    await TestBed.inject(LanguageService).use('pl');
    const { tableRows, periodNames } = await render(points);

    expect(tableRows()[1]).toEqual(['FTP', '12 wrz', '265 W · 3,20 W/kg']);
    expect(periodNames()).toEqual(['1 rok', 'Wszystko']);
  });

  // AC-15
  it('draws a single result', async () => {
    const { draw } = await render(points.slice(2));

    expect((await draw()).chart()!['ftp']).toHaveLength(1);
  });

  // AC-15 and AC-16, and task 94, AC-3 to AC-5
  it('opens on 1 year, says so when it has no result, and shows the older ones on All', async () => {
    const { text, legend, tableRows, periods, periodNames, untilAsked, settle } = await render([]);
    expect(text()).toContain('Nothing in this period.');
    expect(text()).not.toContain(noneWithWeight);
    expect(legend()).toEqual(['FTP']);
    expect(periodNames()).toEqual(['1 year', 'All']);
    expect(periods().map((period) => period.checked)).toEqual([true, false]);

    periods()[1].click();
    await untilAsked();
    expectChart('ALL').flush({ points: [{ date: '2025-11-10', watts: 240, wattsPerKilogram: 2.84 }] });
    await settle();

    expect(tableRows()).toEqual([['FTP', 'Nov 10, 2025', '240 W · 2.84 W/kg']]);
    expect(text()).not.toContain('Nothing in this period.');
  });

  // Task 85, AC-6 and AC-7, and task 94, AC-6
  it('says so when no result of the period has a W/kg, and draws one once its date has a weighing', async () => {
    const { text, tableRows, element, fixture, untilAsked, settle } = await render(points.slice(0, 1));

    expect(text()).toContain(noneWithWeight);
    expect(text()).not.toContain('Nothing in this period.');
    expect(element.querySelector('table, [data-testid="chart-drawing"]')).toBeNull();

    fixture.componentRef.setInput('revision', 1);
    await untilAsked();
    expectChart().flush({ points: [{ ...points[0], wattsPerKilogram: 2.89 }] });
    await settle();

    expect(tableRows()).toEqual([['FTP', 'Jan 10', '240 W · 2.89 W/kg']]);
    expect(text()).not.toContain(noneWithWeight);
  });

  it('keeps the old line until another period is answered', async () => {
    const { tableRows, periods, untilAsked, settle } = await render(points.slice(2));

    periods()[1].click();
    await untilAsked();
    expect(tableRows()).toHaveLength(1);

    expectChart('ALL').flush({ points });
    await settle();
    expect(tableRows()).toHaveLength(2);
  });

  // AC-14 and AC-24
  it('asks again when the page says the entries changed', async () => {
    const { fixture, tableRows, untilAsked, settle } = await render(points.slice(0, 2));

    fixture.componentRef.setInput('revision', 1);
    await untilAsked();
    expectChart().flush({ points });
    await settle();

    expect(tableRows()).toHaveLength(2);
  });

  // AC-18
  it("says so when its points can't be loaded, and asks again", async () => {
    const { alert, clickButton, untilAsked, settle, tableRows } = await render(null);
    expect(alert()).toBe("Couldn't load the chart.");

    void clickButton('Try again');
    await untilAsked();
    expectChart().flush({ points });
    await settle();

    expect(tableRows()).toHaveLength(2);
  });
});
