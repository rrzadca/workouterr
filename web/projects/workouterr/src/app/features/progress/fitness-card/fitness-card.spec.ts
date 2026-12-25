import { HttpTestingController } from '@angular/common/http/testing';
import { DeferBlockState, TestBed } from '@angular/core/testing';
import type { DayTrainingResponse, FitnessChartResponse, FitnessDayResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { configurePageTests, screenOf } from '../../../core/testing/page.testing';
import { dayMs, isoDate } from '../../../core/utils/week';
import { FakeLinesChart, pickYear, useFakeLinesChart, yearSelect } from '../../charts/charts.testing';
import { FitnessCard } from './fitness-card';

// A Thursday.
const today = Date.UTC(2026, 11, 17);

const training = (name: string, load: number, kind: DayTrainingResponse['kind'] = 'ACTIVITY') => ({ name, kind, load });
function day(date: string, [fitness, fatigue]: [number, number], ...trainings: DayTrainingResponse[]) {
  const load = trainings.reduce((sum, { load }) => sum + load, 0);
  return { date, load, fitness, fatigue, form: fitness - fatigue, trainings };
}
const answer = (days: FitnessDayResponse[], hasRestingHeartRate = true): FitnessChartResponse => ({
  hasRestingHeartRate,
  days,
});
// The spec's worked example.
const fourDays = answer([
  day('2026-12-14', [2, 12], training('Morning ride', 84)),
  day('2026-12-15', [2, 10]),
  day('2026-12-16', [3, 17], training('Push', 40, 'SESSION'), training('Evening walk', 15)),
  day('2026-12-17', [3, 14]),
]);
// Every day of the three weeks up to a last one.
const threeWeeksTo = (last: number) =>
  answer(Array.from({ length: 22 }, (_, index) => day(isoDate(last - (21 - index) * dayMs), [index, 1])));

// Task 91
describe('FitnessCard', () => {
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

  const expectDays = (period = 'THREE_MONTHS', date = '2026-12-17') =>
    httpTesting.expectOne(`/api/progress/fitness?today=${date}&period=${period}`);
  const expectYear = (year: number) => httpTesting.expectOne(`/api/progress/fitness?today=2026-12-17&year=${year}`);

  async function render(response: FitnessChartResponse, now = today) {
    const fixture = TestBed.createComponent(FitnessCard);
    fixture.componentRef.setInput('today', now);
    fixture.componentRef.setInput('years', [2024, 2025, 2026]);
    fixture.detectChanges();
    expectDays('THREE_MONTHS', isoDate(now)).flush(response);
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
      link: () => element.querySelector('a'),
      periods: () => [...element.querySelectorAll<HTMLInputElement>('input[type="radio"]')],
      box: () => ({
        heading: clean(element.querySelector('[data-part="heading"]')?.textContent),
        numbers: cells('[data-testid="chart-box"] [data-row]', '[data-part]'),
        trainings: cells('[data-testid="chart-box"] [data-day-row]', '[data-part]'),
      }),
      tableRows: () => cells('tbody tr', 'th, td'),
      async draw() {
        await (await fixture.getDeferBlocks())[0].render(DeferBlockState.Complete);
        await fixture.whenStable();
        return fixture.debugElement.query((node) => node.componentInstance instanceof FakeLinesChart)
          .componentInstance as FakeLinesChart;
      },
    };
  }

  // AC-18 and AC-21; opens on 3 months since task 94 (AC-1)
  it('has the three lines in order, each with a stroke and a colour of its own, a point a day', async () => {
    const { legend, periods, draw } = await render(fourDays);

    expect(legend()).toEqual(['Fitness', 'Fatigue', 'Form']);
    expect(periods().map(({ checked }) => checked)).toEqual([true, false]);
    const drawing = await draw();
    const lines = drawing.lines()!;
    expect(lines.map(({ id, stroke }) => [id, stroke])).toEqual([
      ['fitness', 'thick'],
      ['fatigue', 'thin'],
      ['form', 'dashed'],
    ]);
    expect(new Set(lines.map(({ token }) => token)).size).toBe(3);
    const heights = (id: string) => drawing.chart()![id].map((point) => drawing.scale()!.height(point));
    expect(heights('fitness')).toEqual([2, 2, 3, 3]);
    expect(heights('fatigue')).toEqual([12, 10, 17, 14]);
    expect(heights('form')).toEqual([-10, -8, -14, -11]);
  });

  // AC-18
  it('asks for the period picked, and keeps the lines until it comes', async () => {
    const { periods, untilAsked, settle, draw } = await render(answer(fourDays.days.slice(2)));
    const drawing = await draw();

    periods()[1].click();
    await untilAsked();
    expect(drawing.chart()!['fitness']).toHaveLength(2);
    expectDays('ONE_YEAR').flush(fourDays);
    await settle();
    expect(drawing.chart()!['fitness']).toHaveLength(4);
  });

  // AC-18
  it("isn't there without any load, and leaves no gap", async () => {
    const { element } = await render(answer([]));

    expect(element.children).toHaveLength(0);
    expect(element.classList).toContain('contents');
  });

  // AC-20
  it("shows a tapped day's numbers and its trainings with their loads", async () => {
    const { box, draw, fixture } = await render(fourDays);
    const drawing = await draw();

    drawing.datePicked.emit('2026-12-16');
    await fixture.whenStable();
    expect(box()).toEqual({
      heading: 'Dec 16',
      numbers: [
        ['Fitness', '3'],
        ['Fatigue', '17'],
        ['Form', '-14'],
      ],
      trainings: [
        ['Push', '40'],
        ['Evening walk', '15'],
      ],
    });

    drawing.dateHovered.emit('2026-12-15');
    await fixture.whenStable();
    expect(box()).toMatchObject({ heading: 'Dec 15', trainings: [] });
  });

  // AC-20
  it('names up to four trainings of a day, else three and the load of the rest', async () => {
    const trainings = [10, 20, 30, 40, 50].map((load, index) => training(`Ride ${index + 1}`, load));
    const { box, draw, fixture } = await render(
      answer([day('2026-12-16', [2, 14], ...trainings.slice(0, 4)), day('2026-12-17', [6, 34], ...trainings)]),
    );
    const drawing = await draw();

    drawing.datePicked.emit('2026-12-16');
    await fixture.whenStable();
    expect(box().trainings).toEqual([
      ['Ride 1', '10'],
      ['Ride 2', '20'],
      ['Ride 3', '30'],
      ['Ride 4', '40'],
    ]);
    drawing.datePicked.emit('2026-12-17');
    await fixture.whenStable();
    expect(box().trainings).toEqual([
      ['Ride 1', '10'],
      ['Ride 2', '20'],
      ['Ride 3', '30'],
      ['2 more', '90'],
    ]);
  });

  // AC-22
  it.each([
    { on: 'a Thursday', now: today, dates: ['Nov 29', 'Dec 6', 'Dec 13', 'Dec 17'] },
    { on: 'a Sunday, once', now: Date.UTC(2026, 11, 20), dates: ['Nov 29', 'Dec 6', 'Dec 13', 'Dec 20'] },
  ])('gives screen readers every Sunday and the last day, $on', async ({ now, dates }) => {
    const { element, tableRows } = await render(threeWeeksTo(now), now);

    expect(tableRows().map(([line, date]) => [line, date])).toEqual(
      ['Fitness', 'Fatigue', 'Form'].flatMap((line) => dates.map((date) => [line, date])),
    );
    expect(tableRows().at(-1)).toEqual(['Form', dates.at(-1), '20']);
    expect(element.querySelector('caption')?.textContent?.trim()).toBe('Every Sunday of the chart, and its last day');
  });

  // Task 92, AC-20: 2024 ends on a Tuesday, 2023 on a Sunday.
  it.each([
    { year: 2024, dates: ['Dec 15, 2024', 'Dec 22, 2024', 'Dec 29, 2024', 'Dec 31, 2024'] },
    { year: 2023, dates: ['Dec 10, 2023', 'Dec 17, 2023', 'Dec 24, 2023', 'Dec 31, 2023'] },
  ])('gives screen readers the Sundays and December 31 of $year', async ({ year, dates }) => {
    const { fixture, tableRows, settle } = await render(fourDays);
    fixture.componentRef.setInput('years', [2023, 2024, 2025, 2026]);
    await fixture.whenStable();

    await pickYear(fixture, String(year));
    expectYear(year).flush(threeWeeksTo(Date.UTC(year, 11, 31)));
    await settle();
    expect(tableRows().slice(0, dates.length + 1)).toEqual([
      ...dates.map((date) => ['Fitness', date, expect.any(String)]),
      ['Fatigue', dates[0], '1'],
    ]);
  });

  // Task 92, AC-18, and task 94, AC-2
  it('stays for an empty year, and while the period from before loads after it', async () => {
    const { fixture, element, text, legend, periods, settle } = await render(fourDays);

    await pickYear(fixture, '2024');
    expectYear(2024).flush(answer([]));
    await settle();
    expect(text()).toContain('Nothing in 2024.');
    expect(legend()).toEqual(['Fitness', 'Fatigue', 'Form']);
    expect(await (await yearSelect(fixture))!.getValueText()).toBe('2024');

    await pickYear(fixture, 'Year');
    expect(element.children).toHaveLength(1);
    expect(text()).toContain('Nothing in 2024.');
    expectDays().flush(fourDays);
    await settle();
    expect(text()).not.toContain('Nothing in');
    expect(periods().map(({ checked }) => checked)).toEqual([true, false]);
  });

  // AC-24 and AC-29
  it.each([
    {
      language: 'en',
      sentence:
        'Estimated from the time and heart rate of your training. It takes about six weeks of history to settle.',
      hint: 'Add your resting heart rate in Settings for a better estimate.',
      lines: ['Fitness', 'Fatigue', 'Form'],
    },
    {
      language: 'pl',
      sentence:
        'Szacowane na podstawie czasu i tętna z treningów. Potrzeba około sześciu tygodni historii, żeby wartości się ustabilizowały.',
      hint: 'Dodaj tętno spoczynkowe w Ustawieniach, żeby szacunek był dokładniejszy.',
      lines: ['Kondycja', 'Zmęczenie', 'Forma'],
    },
  ] as const)('says that it is an estimate, and how to improve it, in $language', async (texts) => {
    await TestBed.inject(LanguageService).use(texts.language);
    const { text, link, legend } = await render(answer(fourDays.days, false));

    expect(text()).toContain(texts.sentence);
    expect(legend()).toEqual(texts.lines);
    expect(link()?.textContent?.trim()).toBe(texts.hint);
    expect(link()?.getAttribute('href')).toBe('/settings');
  });

  // AC-29
  it('has no hint with a resting heart rate', async () => {
    const { text, link } = await render(fourDays);

    expect(text()).toContain('Estimated from');
    expect(link()).toBeNull();
  });
});
