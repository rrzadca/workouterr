import { HttpTestingController } from '@angular/common/http/testing';
import { DeferBlockState, TestBed } from '@angular/core/testing';
import type { PlanLineResponse, SessionsVolumeChartResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { configurePageTests, screenOf } from '../../../core/testing/page.testing';
import { weightLiftedScale } from '../../charts/chart-format';
import {
  FakeLinesChart,
  filterSelect,
  optionsOf,
  pickYear,
  useFakeLinesChart,
  yearSelect,
} from '../../charts/charts.testing';
import { lineLooks, trendLook } from '../../charts/line-looks';
import { SessionsVolumeCard } from './sessions-volume-card';

const idOf = (number: number) => `0c1d2e3f-0000-4000-8000-00000000000${number}`;
const line = (
  number: number,
  name: string,
  points: [string, number, ...string[]][],
  isArchived = false,
): PlanLineResponse => ({
  planId: idOf(number),
  name,
  isArchived,
  points: points.map(([date, weightLifted, ...routineNames]) => ({ date, weightLifted, routineNames })),
});
const winter = line(1, 'Winter', [
  ['2026-12-05', 4520.5, 'Push day'],
  ['2026-12-12', 812.25, 'Arms'],
]);
const autumn = line(2, 'Autumn', [['2025-12-30', 12_358, 'Full body']], true);

const withTrend = (plan: PlanLineResponse, from: number, to: number): PlanLineResponse => ({
  ...plan,
  trend: {
    from: { date: plan.points[0].date, weightLifted: from },
    to: { date: plan.points.at(-1)!.date, weightLifted: to },
  },
});
// The trends are the API's, whatever the points are.
const risingWinter = withTrend(winter, 4310, 4870);
const fallingAutumn = withTrend(
  line(
    2,
    'Autumn',
    [
      ['2026-12-01', 900, 'Full body'],
      ['2026-12-08', 100, 'Full body'],
      ['2026-12-15', 50, 'Full body'],
    ],
    true,
  ),
  775,
  -75,
);

describe('SessionsVolumeCard', () => {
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

  const expectChart = (range = 'period=THREE_MONTHS', today = '2026-12-17') =>
    httpTesting.expectOne(`/api/progress/session-volumes?today=${today}&${range}`);
  const answer = (...lines: PlanLineResponse[]): SessionsVolumeChartResponse => ({ lines, hasSessions: true });

  async function render(first: SessionsVolumeChartResponse) {
    const fixture = TestBed.createComponent(SessionsVolumeCard);
    // Thursday 17 December 2026.
    fixture.componentRef.setInput('today', Date.UTC(2026, 11, 17));
    fixture.componentRef.setInput('years', [2024, 2025, 2026]);
    fixture.detectChanges();
    // AC-19: 3 months first.
    expectChart().flush(first);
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
      boxHeading: () => clean(element.querySelector('[data-testid="chart-box"] [data-part="heading"]')?.textContent),
      boxRows: () => cells('[data-testid="chart-box"] [data-row]', '[data-part]'),
      // What screen readers get for the trends.
      sentences: () => [...element.querySelectorAll('.sr-only p')].map((sentence) => clean(sentence.textContent)),
      async pickPlan(name: string) {
        await (await filterSelect(fixture))!.selectOption({ text: name });
        await fixture.whenStable();
      },
      headings: () => cells('thead tr', 'th')[0],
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

  // AC-17
  it('has a line for every plan, by name, each with its own look, and marks an archived one', async () => {
    const { fixture, legend, markers, draw } = await render(answer(winter, autumn));

    expect(legend()).toEqual(['Autumn (archived)', 'Winter']);
    const looks = Object.values(lineLooks).slice(0, 2);
    expect(markers()).toEqual(looks.map(({ marker }) => marker));
    const drawing = await draw();
    expect(drawing.lines()!.map(({ id, token }) => [id, token])).toEqual([
      [idOf(2), looks[0].token],
      [idOf(1), looks[1].token],
    ]);
    expect(drawing.chart()![idOf(1)]).toEqual(winter.points);
    expect(drawing.scale()).toBe(weightLiftedScale);

    await TestBed.inject(LanguageService).use('pl');
    await fixture.whenStable();
    expect(legend()).toEqual(['Autumn (zarchiwizowane)', 'Winter']);
  });

  // AC-18
  it("shows each plan's weight lifted and routine at a tapped date, with its own date when earlier", async () => {
    const { fixture, boxHeading, boxRows, draw } = await render(answer(winter, autumn));
    (await draw()).datePicked.emit('2026-12-05');
    await fixture.whenStable();

    expect(boxHeading()).toBe('Dec 5');
    expect(boxRows()).toEqual([
      ['Autumn (archived)', '12,358 kg', 'Dec 30, 2025', 'Full body'],
      ['Winter', '4,520.5 kg', 'Push day'],
    ]);

    await TestBed.inject(LanguageService).use('pl');
    await fixture.whenStable();
    expect(boxRows().map(([, weight]) => weight)).toEqual(['12 358 kg', '4520,5 kg']);
  });

  // AC-6 and AC-18
  it('names both routines of a day with two sessions', async () => {
    const { fixture, boxRows, draw, tableRows } = await render(
      answer(line(1, 'Winter', [['2026-12-12', 700, 'Push day', 'Arms']])),
    );
    (await draw()).datePicked.emit('2026-12-12');
    await fixture.whenStable();

    expect(boxRows()).toEqual([['Winter', '700 kg', 'Push day, Arms']]);
    expect(tableRows()).toEqual([['Winter', 'Dec 12', 'Push day, Arms', '700 kg']]);
  });

  // AC-18
  it.each([
    {
      language: 'en',
      title: 'Sessions volume',
      subtitle: 'Weight × reps of all sets in each session of a training plan.',
      headings: ['Plan', 'Date', 'Routine', 'Weight lifted'],
      rows: [
        ['Autumn (archived)', 'Dec 30, 2025', 'Full body', '12,358 kg'],
        ['Winter', 'Dec 5', 'Push day', '4,520.5 kg'],
        ['Winter', 'Dec 12', 'Arms', '812.25 kg'],
      ],
    },
    {
      language: 'pl',
      title: 'Objętość treningów',
      subtitle: 'Ciężar × powtórzenia ze wszystkich serii każdego treningu z planu.',
      headings: ['Plan', 'Data', 'Rutyna', 'Podniesiony ciężar'],
      rows: [
        ['Autumn (zarchiwizowane)', '30 gru 2025', 'Full body', '12 358 kg'],
        ['Winter', '5 gru', 'Push day', '4520,5 kg'],
        ['Winter', '12 gru', 'Arms', '812,25 kg'],
      ],
    },
  ] as const)(
    'has its title, and a table of every session for screen readers, in $language',
    async ({ language, title, subtitle, headings, rows }) => {
      await TestBed.inject(LanguageService).use(language);
      const { element, text, headings: shownHeadings, tableRows } = await render(answer(winter, autumn));

      expect(element.querySelector('h2')?.textContent?.trim()).toBe(title);
      expect(text()).toContain(subtitle);
      expect(shownHeadings()).toEqual(headings);
      expect(tableRows()).toEqual(rows);
    },
  );

  // AC-19
  it('asks for 1 year and for a picked year, keeps the old lines meanwhile, and goes back to the period', async () => {
    const { fixture, periods, untilAsked, settle, tableRows } = await render(answer(winter));
    expect(periods().map((period) => period.checked)).toEqual([true, false]);

    periods()[1].click();
    await untilAsked();
    expect(tableRows()).toHaveLength(2);
    expectChart('period=ONE_YEAR').flush(answer(winter, autumn));
    await settle();
    expect(tableRows()).toHaveLength(3);

    await pickYear(fixture, '2025');
    expectChart('year=2025').flush(answer(autumn));
    await settle();
    expect(tableRows()).toHaveLength(1);
    expect(periods().map((period) => period.checked)).toEqual([false, false]);

    await pickYear(fixture, 'Year');
    expectChart('period=ONE_YEAR').flush(answer(winter, autumn));
    await settle();
    expect(await (await yearSelect(fixture))!.getValueText()).toBe('Year');
    expect(periods().map((period) => period.checked)).toEqual([false, true]);
  });

  // AC-19
  it.each([
    { language: 'en', none: 'Year', inPeriod: 'Nothing in this period.', inYear: 'Nothing in 2024.' },
    { language: 'pl', none: 'Rok', inPeriod: 'Brak wpisów w tym okresie.', inYear: 'Brak wpisów w 2024 roku.' },
  ] as const)('stays and says so without a session in the days shown, in $language', async (words) => {
    await TestBed.inject(LanguageService).use(words.language);
    const { fixture, text, settle, periods } = await render(answer());
    expect(text()).toContain(words.inPeriod);
    expect(periods()).toHaveLength(2);

    await pickYear(fixture, '2024');
    expectChart('year=2024').flush(answer());
    await settle();
    expect(text()).toContain(words.inYear);
  });

  // AC-20
  it("isn't there for a user whose plan sessions never lifted anything", async () => {
    const { element } = await render({ lines: [], hasSessions: false });

    expect(element.textContent?.trim()).toBe('');
  });

  describe('trend (task 130)', () => {
    // AC-8
    it("is dashed in its line's colour, last in the legend, with both ends in a sentence", async () => {
      const { fixture, element, legend, sentences, draw, boxRows } = await render(answer(risingWinter));
      const look = trendLook(lineLooks.circle);

      expect(legend()).toEqual(['Winter', 'Trend']);
      const marker = element.querySelector('li:last-child svg')!;
      expect(marker.getAttribute('class')).toContain(look.colourClass);
      expect(marker.querySelector('path')!.getAttribute('stroke-dasharray')).toBe('5 3.5');
      expect(sentences()).toEqual(['Trend: from 4,310 kg to 4,870 kg.']);
      const drawing = await draw();
      expect(drawing.trend()).toMatchObject([
        {
          id: idOf(1),
          look,
          from: { date: '2026-12-05', height: 4310 },
          to: { date: '2026-12-12', height: 4870 },
        },
      ]);
      drawing.datePicked.emit('2026-12-12');
      await fixture.whenStable();
      expect(boxRows().map(([name]) => name)).toEqual(['Winter']);

      await TestBed.inject(LanguageService).use('pl');
      await fixture.whenStable();
      expect(sentences()).toEqual(['Trend: od 4310 kg do 4870 kg.']);
    });

    // AC-9 and AC-10
    it('is one for each plan, named with it, and is written as 0 kg where it ends below', async () => {
      const { fixture, legend, sentences, draw } = await render(answer(risingWinter, fallingAutumn));

      expect(legend()).toEqual(['Autumn (archived)', 'Winter', 'Trend: Autumn (archived)', 'Trend: Winter']);
      expect(sentences()).toEqual([
        'Trend: Autumn (archived), from 775 kg to 0 kg.',
        'Trend: Winter, from 4,310 kg to 4,870 kg.',
      ]);
      expect((await draw()).trend()).toMatchObject([
        { look: trendLook(lineLooks.circle), to: { height: -75 } },
        { look: trendLook(lineLooks.square), to: { height: 4870 } },
      ]);

      await TestBed.inject(LanguageService).use('pl');
      await fixture.whenStable();
      expect(sentences()[1]).toBe('Trend: Winter, od 4310 kg do 4870 kg.');
    });

    // AC-9: the lines decide, not the trends.
    it('is named with its plan beside a line without one', async () => {
      const { legend } = await render(answer(risingWinter, { ...autumn, trend: null }));

      expect(legend()).toEqual(['Autumn (archived)', 'Winter', 'Trend: Winter']);
    });

    // AC-15
    it("isn't there from an API older than it, and the select works", async () => {
      const { legend, sentences, pickPlan } = await render(answer(winter, autumn));
      expect(legend()).toEqual(['Autumn (archived)', 'Winter']);
      expect(sentences()).toEqual([]);

      await pickPlan('Winter');
      expect(legend()).toEqual(['Winter']);
    });
  });

  describe('select of a training plan (task 130)', () => {
    // AC-11
    it('has all plans first and picked, then those of the legend', async () => {
      const { fixture, element, legend } = await render(answer(winter, autumn));
      const select = (await filterSelect(fixture))!;

      expect(await select.getValueText()).toBe('All plans');
      expect(await optionsOf(select)).toEqual(['All plans', 'Autumn (archived)', 'Winter']);
      expect(element.querySelector('[role="combobox"]')!.getAttribute('aria-label')).toBe('Training plan');
      expect(legend()).toHaveLength(2);

      await TestBed.inject(LanguageService).use('pl');
      await fixture.whenStable();
      expect(await select.getValueText()).toBe('Wszystkie plany');
      expect(await optionsOf(select)).toEqual(['Wszystkie plany', 'Autumn (zarchiwizowane)', 'Winter']);
      expect(element.querySelector('[role="combobox"]')!.getAttribute('aria-label')).toBe('Plan treningowy');
    });

    // AC-11
    it('is there with one plan too', async () => {
      const { fixture, pickPlan, legend } = await render(answer(risingWinter));
      expect(await optionsOf((await filterSelect(fixture))!)).toEqual(['All plans', 'Winter']);

      await pickPlan('Winter');
      expect(legend()).toEqual(['Winter', 'Trend']);
    });

    // AC-12: `verify` finds any request.
    it('shows the picked plan alone, with the look it had, and then all again', async () => {
      const { fixture, legend, markers, sentences, tableRows, boxRows, draw, pickPlan } = await render(
        answer(risingWinter, fallingAutumn),
      );
      const drawing = await draw();
      drawing.datePicked.emit('2026-12-12');
      await fixture.whenStable();
      expect(boxRows()).toHaveLength(2);

      await pickPlan('Winter');
      expect(boxRows()).toEqual([]);
      expect(legend()).toEqual(['Winter', 'Trend']);
      expect(markers()[0]).toBe(lineLooks.square.marker);
      expect(sentences()).toEqual(['Trend: from 4,310 kg to 4,870 kg.']);
      expect(tableRows().map(([name]) => name)).toEqual(['Winter', 'Winter']);
      expect(drawing.lines()).toMatchObject([{ id: idOf(1), token: lineLooks.square.token }]);
      expect(Object.keys(drawing.chart()!)).toEqual([idOf(1)]);
      expect(drawing.trend()).toMatchObject([{ id: idOf(1), look: trendLook(lineLooks.square) }]);
      drawing.datePicked.emit('2026-12-12');
      await fixture.whenStable();
      expect(boxRows()).toEqual([['Winter', '812.25 kg', 'Arms']]);

      await pickPlan('All plans');
      expect(legend()).toHaveLength(4);
      expect(tableRows()).toHaveLength(5);
    });

    // AC-13 and AC-14
    it('keeps the pick in another period or year, also in one without the plan, which it still names', async () => {
      const { fixture, legend, text, periods, untilAsked, settle, pickPlan } = await render(answer(winter, autumn));
      const select = (await filterSelect(fixture))!;
      await pickPlan('Autumn (archived)');

      periods()[1].click();
      await untilAsked();
      expectChart('period=ONE_YEAR').flush(answer(winter, autumn));
      await settle();
      expect(legend()).toEqual(['Autumn (archived)']);

      await pickYear(fixture, '2026');
      expectChart('year=2026').flush(answer(winter));
      await settle();
      expect(legend()).toEqual([]);
      expect(text()).toContain('Nothing in 2026.');
      expect(await select.getValueText()).toBe('Autumn (archived)');
      expect(await optionsOf(select)).toEqual(['All plans', 'Autumn (archived)', 'Winter']);

      await pickYear(fixture, 'Year');
      expectChart('period=ONE_YEAR').flush(answer(winter));
      await settle();
      expect(text()).toContain('Nothing in this period.');

      await pickYear(fixture, '2025');
      expectChart('year=2025').flush(answer(autumn));
      await settle();
      expect(legend()).toEqual(['Autumn (archived)']);

      // Unpicked where it has nothing, it is no longer offered.
      await pickYear(fixture, '2026');
      expectChart('year=2026').flush(answer(winter));
      await settle();
      await pickPlan('All plans');
      expect(legend()).toEqual(['Winter']);
      expect(await optionsOf(select)).toEqual(['All plans', 'Winter']);
    });
  });

  it('asks again when the day changes', async () => {
    const { fixture, untilAsked, settle, tableRows } = await render(answer(winter));

    fixture.componentRef.setInput('today', Date.UTC(2026, 11, 18));
    await untilAsked();
    expectChart('period=THREE_MONTHS', '2026-12-18').flush(answer(autumn));
    await settle();

    expect(tableRows()).toHaveLength(1);
  });
});
