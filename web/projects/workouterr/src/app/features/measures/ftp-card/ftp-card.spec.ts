import { HttpTestingController } from '@angular/common/http/testing';
import { DeferBlockState, TestBed } from '@angular/core/testing';
import type { FtpPointResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { configurePageTests, screenOf } from '../../../core/testing/page.testing';
import { FakeLinesChart, useFakeLinesChart } from '../../charts/charts.testing';
import { lineLooks } from '../../charts/line-looks';
import { FtpCard } from './ftp-card';

// Today is Thursday 17 December 2026. The first has no weight up to its week.
const points: FtpPointResponse[] = [
  { date: '2026-01-10', watts: 240, wattsPerKilogram: null },
  { date: '2026-03-07', watts: 250, wattsPerKilogram: 3.01 },
  { date: '2026-09-12', watts: 265, wattsPerKilogram: 3.2 },
];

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

  async function render(answer: FtpPointResponse[] | null) {
    const fixture = TestBed.createComponent(FtpCard);
    fixture.componentRef.setInput('today', Date.UTC(2026, 11, 17));
    fixture.componentRef.setInput('revision', 0);
    fixture.detectChanges();
    if (answer) {
      expectChart().flush({ points: answer });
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

  // Task 78, AC-15
  it('has one line in watts, and a tapped date with its watts and W/kg, without a change', async () => {
    const { draw, box, fixture, legend, columns, tableRows } = await render(points);

    expect(legend()).toEqual(['FTP']);
    const drawing = await draw();
    expect(drawing.lines()!.map(({ id, token }) => [id, token])).toEqual([['ftp', lineLooks.star.token]]);
    expect(drawing.chart()!['ftp'].map((point) => drawing.scale()!.height(point))).toEqual([240, 250, 265]);

    drawing.datePicked.emit('2026-09-12');
    await fixture.whenStable();
    expect(box()).toMatch(/^Sep 12 ?FTP ?265 W · 3\.20 W\/kg$/);
    drawing.datePicked.emit('2026-01-10');
    await fixture.whenStable();
    expect(box()).toMatch(/^Jan 10 ?FTP ?240 W$/);

    expect(columns()).toEqual(['Result', 'Date', 'Value']);
    expect(tableRows()).toEqual([
      ['FTP', 'Jan 10', '240 W'],
      ['FTP', 'Mar 7', '250 W · 3.01 W/kg'],
      ['FTP', 'Sep 12', '265 W · 3.20 W/kg'],
    ]);
  });

  it('writes in Polish with decimal commas', async () => {
    await TestBed.inject(LanguageService).use('pl');
    const { tableRows, periodNames } = await render(points);

    expect(tableRows()[2]).toEqual(['FTP', '12 wrz', '265 W · 3,20 W/kg']);
    expect(periodNames()).toEqual(['1 rok', 'Wszystko']);
  });

  // AC-15
  it('draws a single result', async () => {
    const { draw } = await render(points.slice(2));

    expect((await draw()).chart()!['ftp']).toHaveLength(1);
  });

  // AC-15 and AC-16
  it('says so without a result in the last year, and shows them with All', async () => {
    const { text, tableRows, periods, periodNames, untilAsked, settle } = await render([]);
    expect(text()).toContain('Nothing in this period.');
    expect(periodNames()).toEqual(['1 year', 'All']);
    expect(periods().map((period) => period.checked)).toEqual([true, false]);

    periods()[1].click();
    await untilAsked();
    expectChart('ALL').flush({ points });
    await settle();

    expect(tableRows()).toHaveLength(3);
  });

  it('keeps the old line until another period is answered', async () => {
    const { tableRows, periods, untilAsked, settle } = await render(points.slice(1));

    periods()[1].click();
    await untilAsked();
    expect(tableRows()).toHaveLength(2);

    expectChart('ALL').flush({ points });
    await settle();
    expect(tableRows()).toHaveLength(3);
  });

  // AC-14 and AC-24
  it('asks again when the page says the entries changed', async () => {
    const { fixture, tableRows, untilAsked, settle } = await render(points.slice(0, 1));

    fixture.componentRef.setInput('revision', 1);
    await untilAsked();
    expectChart().flush({ points: points.slice(0, 2) });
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

    expect(tableRows()).toHaveLength(3);
  });
});
