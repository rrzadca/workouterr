import { HttpTestingController } from '@angular/common/http/testing';
import { DeferBlockState, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { VolumeChartResponse, VolumeLineResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { FakeLinesChart, pickYear, useFakeLinesChart, yearSelect } from '../../charts/charts.testing';
import { lineLooks } from '../../charts/line-looks';
import { configurePageTests, screenOf } from '../../../core/testing/page.testing';
import { VolumeCard } from './volume-card';

const idOf = (number: number) => `0c1d2e3f-0000-4000-8000-00000000000${number}`;
const line = (
  number: number,
  name: string,
  points: [string, number, number, number, number][] = [],
  isArchived = false,
) => ({
  exerciseId: idOf(number),
  name,
  isArchived,
  points: points.map(([date, volume, changePercent, topWeight, topWeightSets]) => ({
    date,
    volume,
    changePercent,
    topWeight,
    topWeightSets,
  })),
});
const squat = line(1, 'Squat', [
  ['2026-12-05', 1080, 0, 60, 3],
  ['2026-12-12', 1460, 35.2, 60, 2],
]);
const bench = line(2, 'Bench press', [['2025-12-30', 612.5, 0, 62.5, 1]]);
const oldPress = line(3, 'Press', [['2026-12-15', 500, 0, 10, 5]], true);
const neverDone = line(4, 'Curl');

describe('VolumeCard', () => {
  let httpTesting: HttpTestingController;

  beforeEach(async () => {
    configurePageTests();
    TestBed.configureTestingModule({
      providers: [provideRouter([])],
    });
    await useFakeLinesChart();
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    vi.useRealTimers();
  });

  const expectChart = (period = 'ONE_YEAR', today = '2026-12-17') =>
    httpTesting.expectOne(`/api/progress/volumes?today=${today}&period=${period}`);
  const expectYear = (year: number) => httpTesting.expectOne(`/api/progress/volumes?today=2026-12-17&year=${year}`);
  const answer = (...lines: VolumeLineResponse[]): VolumeChartResponse => ({ lines });

  async function render(...lines: VolumeLineResponse[]) {
    const fixture = TestBed.createComponent(VolumeCard);
    // Thursday 17 December 2026.
    fixture.componentRef.setInput('today', Date.UTC(2026, 11, 17));
    fixture.componentRef.setInput('years', [2024, 2025, 2026]);
    fixture.detectChanges();
    expectChart().flush(answer(...lines));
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
    };
  }

  // AC-21
  it('has a line for every chosen exercise, by name, each with its own colour and marker', async () => {
    const { legend, markers, draw } = await render(squat, neverDone, oldPress, bench);

    expect(legend()).toEqual(['Bench press', 'Curl', 'Press (archived)', 'Squat']);
    const looks = Object.values(lineLooks).slice(0, 4);
    expect(markers()).toEqual(looks.map(({ marker }) => marker));
    // The real values are only in the box and the screen readers' table.
    expect(legend().join(' ')).not.toMatch(/kg|%/);

    const drawing = await draw();
    expect(drawing.lines()!.map(({ id, token }) => [id, token])).toEqual(
      [2, 4, 3, 1].map((number, index) => [idOf(number), looks[index].token]),
    );
    expect(drawing.chart()![idOf(1)]).toEqual(squat.points);
  });

  it('has six looks, all different', () => {
    const looks = Object.values(lineLooks);
    expect(looks).toHaveLength(6);
    for (const key of ['token', 'colourClass', 'marker'] as const) {
      expect(new Set(looks.map((look) => look[key])).size).toBe(6);
    }
  });

  // AC-22; task 76, AC-6
  it("shows each started line's weight × sets and change at a tapped date, with its own date when earlier", async () => {
    const { fixture, box, draw } = await render(squat, neverDone, oldPress, bench);
    const drawing = await draw();
    expect(box()).toBeNull();

    drawing.datePicked.emit('2026-12-12');
    await fixture.whenStable();
    expect(box()).toEqual({
      heading: 'Dec 12',
      rows: [
        ['Bench press', 'Dec 30, 2025', '62.5 kg × 1 set', '0.0%'],
        ['Squat', '60 kg × 2 sets', '+35.2%'],
      ],
    });

    drawing.datePicked.emit('2026-12-12');
    await fixture.whenStable();
    expect(box()).toBeNull();
  });

  // AC-22; opens on 1 year since task 78 (AC-26)
  it('closes the box for another period, and keeps the old lines until its points come', async () => {
    const { fixture, box, draw, periods, untilAsked, settle, legend, tableRows } = await render(squat);
    const drawing = await draw();
    drawing.datePicked.emit('2026-12-12');
    await fixture.whenStable();
    expect(box()).not.toBeNull();
    expect(periods().map((period) => period.checked)).toEqual([false, true]);

    periods()[0].click();
    await untilAsked();
    expect(box()).toBeNull();
    expect(legend()).toEqual(['Squat']);
    expect(tableRows()).toHaveLength(2);

    expectChart('THREE_MONTHS').flush(answer(line(1, 'Squat', [['2026-10-05', 900, 0, 45, 2]])));
    await settle();
    expect(tableRows()).toEqual([['Squat', 'Oct 5', '45 kg × 2 sets', '0.0%']]);
  });

  // Task 92, AC-16 to AC-18
  it('asks for a picked year, says when it is empty, and goes back to the period from before', async () => {
    const { fixture, box, draw, periods, text, legend, tableRows, settle, untilAsked } = await render(squat);
    const drawing = await draw();
    drawing.datePicked.emit('2026-12-12');
    await fixture.whenStable();

    await pickYear(fixture, '2024');
    expect(box()).toBeNull();
    expect(periods().map((period) => period.checked)).toEqual([false, false]);
    expect(tableRows()).toHaveLength(2);
    expectYear(2024).flush(answer(line(1, 'Squat')));
    await settle();
    expect(text()).toContain('Nothing in 2024.');
    expect(legend()).toEqual(['Squat']);

    // The empty year on screen, not the one that loads.
    await pickYear(fixture, '2025');
    expect(text()).toContain('Nothing in 2024.');
    expectYear(2025).flush(answer(line(1, 'Squat', [['2025-12-30', 900, 0, 45, 2]])));
    await settle();
    expect(tableRows()).toEqual([['Squat', 'Dec 30, 2025', '45 kg × 2 sets', '0.0%']]);

    periods()[1].click();
    await untilAsked();
    expectChart().flush(answer(squat));
    await settle();
    expect(await (await yearSelect(fixture))!.getValueText()).toBe('Year');
    expect(periods().map((period) => period.checked)).toEqual([false, true]);
    expect(tableRows()).toHaveLength(2);
  });

  // Task 92, AC-18
  it('says that a year is empty in Polish', async () => {
    await TestBed.inject(LanguageService).use('pl');
    const { fixture, text, settle } = await render(squat);
    await pickYear(fixture, '2024');
    expectYear(2024).flush(answer(line(1, 'Squat')));
    await settle();

    expect(text()).toContain('Brak wpisów w 2024 roku.');
  });

  // AC-23
  it('says how to choose an exercise when none is, with a link, and no switch or legend', async () => {
    const { fixture, element, text, legend, periods } = await render();
    expect(await yearSelect(fixture)).toBeNull();

    expect(text()).toContain(
      'No exercise is shown here yet. Turn on “Show in progress” in an exercise to add its line.',
    );
    expect(element.querySelector('a')?.getAttribute('href')).toBe('/exercises');
    expect(legend()).toEqual([]);
    expect(periods()).toHaveLength(0);
  });

  // AC-23
  it('says so when no chosen exercise has a point in the period, with the switch and the legend', async () => {
    const { element, text, legend, periods } = await render(neverDone);

    expect(text()).toContain('Nothing in this period.');
    expect(element.querySelector('a')).toBeNull();
    expect(legend()).toEqual(['Curl']);
    expect(periods()).toHaveLength(2);
  });

  // AC-23
  it('shows a single point at 0%', async () => {
    const { tableRows } = await render(oldPress);

    expect(tableRows()).toEqual([['Press (archived)', 'Dec 15', '10 kg × 5 sets', '0.0%']]);
  });

  // Task 76: an API from before the weights, during a deploy.
  it('has a dash for a point without its weight', async () => {
    const { tableRows } = await render({
      ...oldPress,
      points: [{ date: '2026-12-15', volume: 500, changePercent: 0 }],
    });

    expect(tableRows()).toEqual([['Press (archived)', 'Dec 15', '–', '0.0%']]);
  });

  // AC-25; task 76, AC-6
  it('gives screen readers a table of every point, in the language on screen', async () => {
    const { element, fixture, tableRows, legend } = await render(squat, oldPress, bench);

    expect([...element.querySelectorAll('thead th')].map((heading) => heading.textContent?.trim())).toEqual([
      'Exercise',
      'Date',
      'Value',
      'Change',
    ]);
    expect(tableRows()).toEqual([
      ['Bench press', 'Dec 30, 2025', '62.5 kg × 1 set', '0.0%'],
      ['Press (archived)', 'Dec 15', '10 kg × 5 sets', '0.0%'],
      ['Squat', 'Dec 5', '60 kg × 3 sets', '0.0%'],
      ['Squat', 'Dec 12', '60 kg × 2 sets', '+35.2%'],
    ]);

    await TestBed.inject(LanguageService).use('pl');
    await fixture.whenStable();
    expect(tableRows().map((row) => row[2])).toEqual([
      '62,5 kg × 1 seria',
      '10 kg × 5 serii',
      '60 kg × 3 serie',
      '60 kg × 2 serie',
    ]);
    expect(legend()[1]).toBe('Press (zarchiwizowane)');
  });

  it('asks again when the day changes', async () => {
    const { fixture, untilAsked, settle, tableRows } = await render(squat);

    fixture.componentRef.setInput('today', Date.UTC(2026, 11, 18));
    await untilAsked();
    expectChart('ONE_YEAR', '2026-12-18').flush(answer(bench));
    await settle();

    expect(tableRows()).toHaveLength(1);
  });
});
