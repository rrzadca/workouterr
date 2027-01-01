import { HttpTestingController } from '@angular/common/http/testing';
import { DeferBlockState, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { VolumeChartResponse, VolumeLineResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { FakeLinesChart, pickYear, useFakeLinesChart, yearSelect } from '../../charts/charts.testing';
import { volumeScale } from '../../charts/chart-format';
import { lineLooks } from '../../charts/line-looks';
import { configurePageTests, screenOf } from '../../../core/testing/page.testing';
import { VolumeCard } from './volume-card';

const idOf = (number: number) => `0c1d2e3f-0000-4000-8000-00000000000${number}`;
const line = (
  number: number,
  name: string,
  points: [string, number, number, number, number[]][] = [],
  isArchived = false,
) => ({
  exerciseId: idOf(number),
  name,
  isArchived,
  points: points.map(([date, volume, changePercent, topWeight, topWeightReps]) => ({
    date,
    volume,
    changePercent,
    topWeight,
    topWeightSets: topWeightReps.length,
    topWeightReps,
  })),
});
const squat = line(1, 'Squat', [
  ['2026-12-05', 1080, 0, 60, [6, 6, 6]],
  ['2026-12-12', 1460, 35.2, 60, [8, 8]],
]);
const bench = line(2, 'Bench press', [['2025-12-30', 625, 0, 62.5, [10]]]);
const oldPress = line(3, 'Press', [['2026-12-15', 500, 0, 10, [10, 10, 10, 10, 10]]], true);
const neverDone = line(4, 'Curl');
const headingsOf = (card: HTMLElement) =>
  [...card.querySelectorAll('thead th')].map((heading) => heading.textContent?.trim());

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

  const expectChart = (period = 'THREE_MONTHS', today = '2026-12-17') =>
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
    // Task 103, AC-7
    expect(drawing.scale()).toBe(volumeScale);
  });

  it('has six looks, all different', () => {
    const looks = Object.values(lineLooks);
    expect(looks).toHaveLength(6);
    for (const key of ['token', 'colourClass', 'marker'] as const) {
      expect(new Set(looks.map((look) => look[key])).size).toBe(6);
    }
  });

  // AC-22; task 103, AC-8 and AC-10
  it("shows each started line's volume, change and what was lifted at a tapped date, with its own date when earlier", async () => {
    const { fixture, box, draw } = await render(squat, neverDone, oldPress, bench);
    const drawing = await draw();
    expect(box()).toBeNull();

    drawing.datePicked.emit('2026-12-12');
    await fixture.whenStable();
    expect(box()).toEqual({
      heading: 'Dec 12',
      rows: [
        ['Bench press', '625 kg', '0.0%', 'Dec 30, 2025', '62.5 kg × 10 reps × 1 set'],
        ['Squat', '1,460 kg', '+35.2%', '60 kg × 8 reps × 2 sets'],
      ],
    });

    drawing.datePicked.emit('2026-12-12');
    await fixture.whenStable();
    expect(box()).toBeNull();
  });

  // AC-22; opens on 3 months since task 94 (AC-1)
  it('closes the box for another period, and keeps the old lines until its points come', async () => {
    const { fixture, box, draw, periods, untilAsked, settle, legend, tableRows } = await render(squat);
    const drawing = await draw();
    drawing.datePicked.emit('2026-12-12');
    await fixture.whenStable();
    expect(box()).not.toBeNull();
    expect(periods().map((period) => period.checked)).toEqual([true, false]);

    periods()[1].click();
    await untilAsked();
    expect(box()).toBeNull();
    expect(legend()).toEqual(['Squat']);
    expect(tableRows()).toHaveLength(2);

    expectChart('ONE_YEAR').flush(answer(line(1, 'Squat', [['2026-03-02', 900, 0, 45, [10, 10]]])));
    await settle();
    expect(tableRows()).toEqual([['Squat', 'Mar 2', '45 kg × 10 reps × 2 sets', '900 kg', '0.0%']]);
  });

  // Task 92, AC-16 to AC-18, and task 94, AC-2
  it('asks for a picked year, says when it is empty, and goes back to the period from before', async () => {
    const { fixture, box, draw, periods, text, legend, tableRows, settle } = await render(squat);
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
    expectYear(2025).flush(answer(line(1, 'Squat', [['2025-12-30', 900, 0, 45, [10, 10]]])));
    await settle();
    expect(tableRows()).toEqual([['Squat', 'Dec 30, 2025', '45 kg × 10 reps × 2 sets', '900 kg', '0.0%']]);

    await pickYear(fixture, 'Year');
    expectChart().flush(answer(squat));
    await settle();
    expect(await (await yearSelect(fixture))!.getValueText()).toBe('Year');
    expect(periods().map((period) => period.checked)).toEqual([true, false]);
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

    expect(tableRows()).toEqual([['Press (archived)', 'Dec 15', '10 kg × 10 reps × 5 sets', '500 kg', '0.0%']]);
  });

  // Task 103, AC-8, AC-9 and AC-11
  it.each([
    {
      weight: 60,
      reps: [8, 8, 8],
      volume: 1440,
      english: '60 kg × 8 reps × 3 sets',
      polish: '60 kg × 8 powt. × 3 serie',
    },
    {
      weight: 62.5,
      reps: [1],
      volume: 62.5,
      english: '62.5 kg × 1 rep × 1 set',
      polish: '62,5 kg × 1 powt. × 1 seria',
    },
    { weight: 60, reps: [10, 8, 6], volume: 1440, english: '60 kg × 10, 8, 6 reps', polish: '60 kg × 10, 8, 6 powt.' },
    { weight: 60, reps: [5, 3, 1], volume: 787.5, english: '60 kg × 5, 3, 1 reps', polish: '60 kg × 5, 3, 1 powt.' },
  ])('writes what was lifted as $english, beside its volume', async ({ weight, reps, volume, english, polish }) => {
    const { fixture, box, draw, tableRows } = await render(line(1, 'Squat', [['2026-12-12', volume, 0, weight, reps]]));
    (await draw()).datePicked.emit('2026-12-12');
    await fixture.whenStable();
    const whole = { 1440: '1,440 kg', 62.5: '63 kg', 787.5: '788 kg' }[volume]!;

    expect(box()!.rows).toEqual([['Squat', whole, '0.0%', english]]);
    expect(tableRows()).toEqual([['Squat', 'Dec 12', english, whole, '0.0%']]);

    await TestBed.inject(LanguageService).use('pl');
    await fixture.whenStable();
    expect(box()!.rows).toEqual([['Squat', whole.replace(',', ''), '0,0%', polish]]);
  });

  // Task 103, AC-13: APIs from before the reps and from before the weight, during a deploy.
  it.each([
    { without: 'its reps', point: { topWeight: 60, topWeightSets: 3 }, lifted: '60 kg × 3 sets' },
    { without: 'its weight too', point: {}, lifted: null },
  ])('has the volume and the change of a point without $without', async ({ point, lifted }) => {
    const { fixture, box, draw, tableRows } = await render({
      ...squat,
      points: [{ date: '2026-12-15', volume: 1080, changePercent: 0, ...point }],
    });
    (await draw()).datePicked.emit('2026-12-15');
    await fixture.whenStable();

    expect(box()!.rows).toEqual([['Squat', '1,080 kg', '0.0%', ...(lifted === null ? [] : [lifted])]]);
    expect(tableRows()).toEqual([['Squat', 'Dec 15', lifted ?? '–', '1,080 kg', '0.0%']]);
  });

  // Task 129, AC-1
  it.each([
    { language: 'en', title: 'Exercises volume' },
    { language: 'pl', title: 'Objętość ćwiczeń' },
  ] as const)('is titled $title', async ({ language, title }) => {
    await TestBed.inject(LanguageService).use(language);
    const { element } = await render(squat);

    expect(element.querySelector('h2')?.textContent?.trim()).toBe(title);
  });

  // Task 103, AC-14
  it.each([
    {
      language: 'en',
      subtitle: "Weight × reps of all the day's sets, and the change since the first day shown. From all routines.",
    },
    {
      language: 'pl',
      subtitle:
        'Ciężar × powtórzenia ze wszystkich serii dnia i zmiana od pierwszego pokazanego dnia. Ze wszystkich rutyn.',
    },
  ] as const)('says that the volume counts every set of the day, in $language', async ({ language, subtitle }) => {
    await TestBed.inject(LanguageService).use(language);
    const { text } = await render(squat);

    expect(text()).toContain(subtitle);
  });

  // AC-25; task 103, AC-12
  it('gives screen readers a table of every point, in the language on screen', async () => {
    const { element, fixture, tableRows, legend } = await render(squat, oldPress, bench);

    expect(headingsOf(element)).toEqual(['Exercise', 'Date', 'Lifted', 'Volume', 'Change']);
    expect(tableRows()).toEqual([
      ['Bench press', 'Dec 30, 2025', '62.5 kg × 10 reps × 1 set', '625 kg', '0.0%'],
      ['Press (archived)', 'Dec 15', '10 kg × 10 reps × 5 sets', '500 kg', '0.0%'],
      ['Squat', 'Dec 5', '60 kg × 6 reps × 3 sets', '1,080 kg', '0.0%'],
      ['Squat', 'Dec 12', '60 kg × 8 reps × 2 sets', '1,460 kg', '+35.2%'],
    ]);

    await TestBed.inject(LanguageService).use('pl');
    await fixture.whenStable();
    expect(tableRows().map((row) => row[2])).toEqual([
      '62,5 kg × 10 powt. × 1 seria',
      '10 kg × 10 powt. × 5 serii',
      '60 kg × 6 powt. × 3 serie',
      '60 kg × 8 powt. × 2 serie',
    ]);
    expect(legend()[1]).toBe('Press (zarchiwizowane)');
  });

  // Task 103, AC-12
  it('has the headings of the table in Polish', async () => {
    await TestBed.inject(LanguageService).use('pl');
    const { element } = await render(squat);

    expect(headingsOf(element)).toEqual(['Ćwiczenie', 'Data', 'Wykonano', 'Objętość', 'Zmiana']);
  });

  it('asks again when the day changes', async () => {
    const { fixture, untilAsked, settle, tableRows } = await render(squat);

    fixture.componentRef.setInput('today', Date.UTC(2026, 11, 18));
    await untilAsked();
    expectChart('THREE_MONTHS', '2026-12-18').flush(answer(bench));
    await settle();

    expect(tableRows()).toHaveLength(1);
  });
});
