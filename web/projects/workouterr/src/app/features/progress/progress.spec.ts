import { HttpTestingController } from '@angular/common/http/testing';
import { DeferBlockBehavior, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  BikeYearsResponse,
  DistanceChartResponse,
  FitnessChartResponse,
  SessionsVolumeChartResponse,
  VolumeChartResponse,
} from '@workouterr/api-client';
import { LanguageService } from '../../core/i18n/language';
import { configurePageTests, screenOf, thursday } from '../../core/testing/page.testing';
import { pickYear, yearSelect } from '../charts/charts.testing';
import { Progress } from './progress';

const squatVolumes: VolumeChartResponse = {
  lines: [
    {
      exerciseId: '0c1d2e3f-0000-4000-8000-000000000001',
      name: 'Squat',
      isArchived: false,
      points: [{ date: '2026-12-05', volume: 1080, changePercent: 0 }],
    },
  ],
};

const distancesOf = (...sportTypes: string[]): DistanceChartResponse => ({
  step: 'WEEK',
  lines: sportTypes.map((sportType) => ({ sportType, points: [{ date: '2026-12-14', kilometers: 12.5 }] })),
});
const noDistances = distancesOf();
const noYears: BikeYearsResponse = { years: [] };
const noFitness: FitnessChartResponse = { hasRestingHeartRate: true, days: [] };
const oneDay: FitnessChartResponse = {
  hasRestingHeartRate: true,
  days: [{ date: '2026-12-17', load: 84, fitness: 2, fatigue: 12, form: -10, trainings: [] }],
};
const noSessions: SessionsVolumeChartResponse = { lines: [], hasSessions: false };
const oneSession: SessionsVolumeChartResponse = {
  hasSessions: true,
  lines: [
    {
      planId: '0c1d2e3f-0000-4000-8000-000000000002',
      name: 'Winter',
      isArchived: false,
      points: [{ date: '2026-12-05', weightLifted: 4520.5, routineNames: ['Push day'] }],
    },
  ],
};
const twoYears: BikeYearsResponse = {
  years: [
    { year: 2025, kilometers: 1230 },
    { year: 2026, kilometers: 64 },
  ],
};

describe('Progress', () => {
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    configurePageTests();
    TestBed.configureTestingModule({
      deferBlockBehavior: DeferBlockBehavior.Manual,
      providers: [provideRouter([])],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    vi.useRealTimers();
  });

  const expectChart = (today = '2026-12-17') =>
    httpTesting.expectOne(`/api/progress/volumes?today=${today}&period=THREE_MONTHS`);
  const expectSessionVolumes = (today = '2026-12-17') =>
    httpTesting.expectOne(`/api/progress/session-volumes?today=${today}&period=THREE_MONTHS`);
  const expectDistances = (chart: 'bike' | 'on-foot', today = '2026-12-17', period = 'ONE_YEAR') =>
    httpTesting.expectOne(`/api/progress/distances/${chart}?today=${today}&period=${period}`);
  const expectYears = (today = '2026-12-17') =>
    httpTesting.expectOne(`/api/progress/distances/bike/years?today=${today}`);
  const expectFitness = (today = '2026-12-17', period = 'THREE_MONTHS') =>
    httpTesting.expectOne(`/api/progress/fitness?today=${today}&period=${period}`);
  // And no fitness, whose card then isn't there.
  function answerDistances(bike = noDistances, onFoot = noDistances, today?: string, years = noYears) {
    expectFitness(today).flush(noFitness);
    expectYears(today).flush(years);
    expectDistances('bike', today).flush(bike);
    expectDistances('on-foot', today).flush(onFoot);
  }
  const expectYearList = (today = '2026-12-17') => httpTesting.expectOne(`/api/progress/years?today=${today}`);
  const serverError = { status: 500, statusText: 'Server Error' };

  // Without years to pick from, or with those given; null when they can't be loaded. Without a session of a plan, whose card
  // then isn't there, or with those given; null for a test that answers itself.
  function open(years: number[] | null = [], sessionVolumes: SessionsVolumeChartResponse | null = noSessions) {
    const fixture = TestBed.createComponent(Progress);
    fixture.detectChanges();
    if (years) {
      expectYearList().flush({ years });
    } else {
      expectYearList().flush(null, serverError);
    }
    if (sessionVolumes) {
      expectSessionVolumes().flush(sessionVolumes);
    }
    const element = fixture.nativeElement as HTMLElement;
    const card = (title: string) =>
      [...element.querySelectorAll('section')].find(
        (section) => section.querySelector('h2')?.textContent?.trim() === title,
      );
    const rows = (title: string, selector: string) =>
      [...(card(title)?.querySelectorAll(selector) ?? [])].map((row) => row.textContent?.replace(/\s+/g, ' ').trim());
    const titles = () => [...element.querySelectorAll('h2')].map((title) => title.textContent?.trim());
    return { ...screenOf(fixture), fixture, card, rows, titles };
  }

  // Task 76, AC-9: `verify` finds any request for the records or the exercises.
  it('shows the volume chart alone without any distance, and asks for no records', async () => {
    const { settle, rows, titles } = open();
    expectChart().flush(squatVolumes);
    answerDistances();
    await settle();

    expect(titles()).toEqual(['Exercises volume']);
    expect(rows('Exercises volume', 'li')).toEqual(['Squat']);
  });

  // Task 75, AC-13 and AC-16
  it('shows the distances of rides and of walks and runs under it', async () => {
    const { settle, rows, titles } = open();
    expectChart().flush(squatVolumes);
    answerDistances(distancesOf('Ride'), distancesOf('Run', 'Walk'));
    await settle();

    expect(titles()).toEqual(['Exercises volume', 'Bike distances', 'Walking and running distances']);
    expect(rows('Bike distances', 'li')).toEqual(['Ride']);
    expect(rows('Walking and running distances', 'li')).toEqual(['Walk', 'Run']);
  });

  // Task 75, AC-17
  it.each([
    { failing: 'bike', title: 'Bike distances', other: 'Walking and running distances' },
    { failing: 'on-foot', title: 'Walking and running distances', other: 'Bike distances' },
  ] as const)(
    "says so on the $failing distances' card alone when they can't be loaded, and asks only for them again",
    async ({ failing, title, other }) => {
      const { settle, rows, card, clickButton, untilAsked } = open();
      const answers = { bike: distancesOf('Ride'), 'on-foot': distancesOf('Walk') };
      expectChart().flush(squatVolumes);
      for (const chart of ['bike', 'on-foot'] as const) {
        if (chart === failing) {
          expectDistances(chart).flush(null, serverError);
        } else {
          expectDistances(chart).flush(answers[chart]);
        }
      }
      expectFitness().flush(noFitness);
      expectYears().flush(noYears);
      await settle();

      expect(card(title)?.querySelector('[role="alert"]')?.textContent).toContain("Couldn't load the chart.");
      for (const shown of ['Exercises volume', other]) {
        expect(card(shown)?.querySelector('[role="alert"]')).toBeNull();
        expect(rows(shown, 'li')).toHaveLength(1);
      }

      void clickButton('Try again');
      await untilAsked();
      await untilAsked();
      expectDistances(failing).flush(answers[failing]);
      await settle();
      expect(card(title)?.querySelector('[role="alert"]')).toBeNull();
      expect(rows(title, 'li')).toHaveLength(1);
    },
  );

  // Task 87, AC-12
  it('shows the rides of each year under the bike distances, the one card without a period switch', async () => {
    const { settle, card, titles } = open();
    expectChart().flush(squatVolumes);
    answerDistances(distancesOf('Ride'), distancesOf('Walk'), undefined, twoYears);
    await settle();

    expect(titles()).toEqual([
      'Exercises volume',
      'Bike distances',
      'Bike distance by year',
      'Walking and running distances',
    ]);
    expect(titles().map((title) => card(title!)!.querySelectorAll('input[type="radio"]').length)).toEqual([2, 2, 0, 2]);
  });

  // Task 87, AC-15
  it("says so on the years' card alone when they can't be loaded, and asks only for them again", async () => {
    const { settle, rows, card, clickButton, untilAsked } = open();
    const title = 'Bike distance by year';
    expectChart().flush(squatVolumes);
    expectDistances('bike').flush(distancesOf('Ride'));
    expectFitness().flush(noFitness);
    expectYears().flush(null, serverError);
    expectDistances('on-foot').flush(distancesOf('Walk'));
    await settle();

    expect(card(title)?.querySelector('[role="alert"]')?.textContent).toContain("Couldn't load the chart.");
    for (const other of ['Exercises volume', 'Bike distances', 'Walking and running distances']) {
      expect(card(other)?.querySelector('[role="alert"]')).toBeNull();
      expect(rows(other, 'li')).toHaveLength(1);
    }

    void clickButton('Try again');
    await untilAsked();
    await untilAsked();
    // `verify` finds any other request.
    expectYears().flush(twoYears);
    await settle();
    expect(card(title)?.querySelector('[role="alert"]')).toBeNull();
    expect(rows(title, 'tbody tr')).toHaveLength(2);
  });

  // Task 75, AC-17
  it('changes the period of one card only', async () => {
    const { settle, card, untilAsked } = open();
    expectChart().flush(squatVolumes);
    answerDistances(distancesOf('Ride'), distancesOf('Walk'));
    await settle();
    const checked = (title: string) =>
      [...card(title)!.querySelectorAll<HTMLInputElement>('input[type="radio"]')].map((radio) => radio.checked);

    card('Bike distances')!.querySelectorAll<HTMLInputElement>('input[type="radio"]')[0].click();
    await untilAsked();
    // `verify` finds any other request.
    expectDistances('bike', '2026-12-17', 'THREE_MONTHS').flush(distancesOf('Ride'));
    await settle();

    expect(checked('Bike distances')).toEqual([true, false]);
    expect(checked('Exercises volume')).toEqual([true, false]);
    expect(checked('Walking and running distances')).toEqual([false, true]);
  });

  // Task 91, AC-18
  it('shows fitness and form first, and changes its period alone', async () => {
    const { settle, card, titles, untilAsked } = open();
    const title = 'Fitness and form';
    expectFitness().flush(oneDay);
    expectChart().flush(squatVolumes);
    expectYears().flush(noYears);
    expectDistances('bike').flush(noDistances);
    expectDistances('on-foot').flush(distancesOf('Walk'));
    await settle();
    expect(titles()).toEqual([title, 'Exercises volume', 'Walking and running distances']);

    card(title)!.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1].click();
    await untilAsked();
    // `verify` finds any other request.
    expectFitness('2026-12-17', 'ONE_YEAR').flush(oneDay);
    await settle();
  });

  // Task 91, AC-23
  it("says so on the fitness card alone when it can't be loaded, and asks only for it again", async () => {
    const { settle, rows, card, clickButton, untilAsked } = open();
    const title = 'Fitness and form';
    expectFitness().flush(null, serverError);
    expectChart().flush(squatVolumes);
    expectYears().flush(twoYears);
    expectDistances('bike').flush(distancesOf('Ride'));
    expectDistances('on-foot').flush(distancesOf('Walk'));
    await settle();

    expect(card(title)?.querySelector('[role="alert"]')?.textContent).toContain("Couldn't load the chart.");
    for (const other of [
      'Exercises volume',
      'Bike distances',
      'Bike distance by year',
      'Walking and running distances',
    ]) {
      expect(card(other)?.querySelector('[role="alert"]')).toBeNull();
      expect(rows(other, 'li')).toHaveLength(1);
    }

    void clickButton('Try again');
    await untilAsked();
    await untilAsked();
    expectFitness().flush(oneDay);
    await settle();
    expect(card(title)?.querySelector('[role="alert"]')).toBeNull();
    expect(rows(title, 'li')).toEqual(['Fitness', 'Form']);
  });

  // Task 129, AC-20
  it('shows the sessions right above the exercises, with the years to pick from', async () => {
    const { settle, card, titles, rows } = open([2025, 2026], oneSession);
    answerAll();
    await settle();

    expect(titles()).toEqual([
      'Fitness and form',
      'Sessions volume',
      'Exercises volume',
      'Bike distances',
      'Bike distance by year',
      'Walking and running distances',
    ]);
    expect(rows('Sessions volume', 'li')).toEqual(['Winter']);
    // Task 130: the plans' too.
    expect(card('Sessions volume')!.querySelectorAll('rad-form-input-select')).toHaveLength(2);
  });

  // Task 129, AC-20
  it("says so on the sessions' card alone when it can't be loaded, and asks only for it again", async () => {
    const { settle, rows, card, titles, clickButton, untilAsked } = open([], null);
    const title = 'Sessions volume';
    expectSessionVolumes().flush(null, serverError);
    answerAll();
    await settle();

    expect(card(title)?.querySelector('[role="alert"]')?.textContent).toContain("Couldn't load the chart.");
    const others = titles().filter((other) => other !== title);
    expect(others).toHaveLength(5);
    expect(others.map((other) => card(other!)!.querySelector('[role="alert"]'))).toEqual(Array(5).fill(null));

    void clickButton('Try again');
    await untilAsked();
    await untilAsked();
    // `verify` finds any other request.
    expectSessionVolumes().flush(oneSession);
    await settle();
    expect(card(title)?.querySelector('[role="alert"]')).toBeNull();
    expect(rows(title, 'li')).toEqual(['Winter']);
  });

  // AC-24
  it("says so on the chart's card alone when it can't be loaded, and asks only for it again", async () => {
    const { settle, rows, card, clickButton, untilAsked } = open();
    expectChart().flush(null, serverError);
    answerDistances(distancesOf('Ride'));
    await settle();

    expect(card('Exercises volume')?.querySelector('[role="alert"]')?.textContent).toContain(
      "Couldn't load the chart.",
    );
    expect(card('Bike distances')?.querySelector('[role="alert"]')).toBeNull();
    expect(rows('Bike distances', 'li')).toEqual(['Ride']);

    // The page isn't stable until the chart is answered, which the harness would wait for.
    void clickButton('Try again');
    await untilAsked();
    await untilAsked();
    expectChart().flush(squatVolumes);
    await settle();
    expect(card('Exercises volume')?.querySelector('[role="alert"]')).toBeNull();
    expect(rows('Exercises volume', 'li')).toEqual(['Squat']);
  });

  it('moves on to a new day when the page is shown again', async () => {
    const { settle, untilAsked } = open();
    expectChart().flush(squatVolumes);
    answerDistances();
    await settle();

    vi.setSystemTime(thursday.getTime() + 86_400_000);
    document.dispatchEvent(new Event('visibilitychange'));
    await untilAsked();

    expectChart('2026-12-18').flush(squatVolumes);
    expectSessionVolumes('2026-12-18').flush(noSessions);
    expectYearList('2026-12-18').flush({ years: [] });
    answerDistances(noDistances, noDistances, '2026-12-18');
    await settle();
  });

  // The three cards with the select, on the page with all five (task 96).
  const cardsWithYears = ['app-volume-card', 'app-distance-card:nth-of-type(1)', 'app-distance-card:nth-of-type(2)'];
  function answerAll(today?: string) {
    expectFitness(today).flush(oneDay);
    expectChart(today).flush(squatVolumes);
    expectYears(today).flush(twoYears);
    expectDistances('bike', today).flush(distancesOf('Ride'));
    expectDistances('on-foot', today).flush(distancesOf('Walk'));
  }

  // Task 94, AC-1, and task 96, AC-2: `answerAll` expects the request of each. The chosen period is in brackets.
  it.each([
    {
      language: 'en',
      fitness: ['[3 months]', '1 year', 'All'],
      volume: ['[3 months]', '1 year'],
      distances: ['3 months', '[1 year]'],
    },
    {
      language: 'pl',
      fitness: ['[3 miesiące]', '1 rok', 'Wszystko'],
      volume: ['[3 miesiące]', '1 rok'],
      distances: ['3 miesiące', '[1 rok]'],
    },
  ] as const)(
    'opens the fitness, with All, and the volume on 3 months, and the distances on 1 year, in $language',
    async ({ language, fitness, volume, distances }) => {
      await TestBed.inject(LanguageService).use(language);
      const { fixture, settle } = open();
      answerAll();
      await settle();

      const cards = [...(fixture.nativeElement as HTMLElement).querySelectorAll('section')];
      const periods = cards.map((card) =>
        [...card.querySelectorAll('rad-form-input-radio')].map((radio) => {
          const name = radio.textContent?.trim();
          return radio.querySelector('input:checked') ? `[${name}]` : name;
        }),
      );
      expect(periods).toEqual([fitness, volume, distances, [], distances]);
    },
  );

  // Task 92, AC-15, task 94, AC-7, and task 96, AC-1
  it('offers the same years on the volume and the two charts of distances, the latest first, none picked', async () => {
    const { fixture, settle, titles, card } = open([2024, 2025, 2026]);
    answerAll();
    await settle();

    expect(titles().map((title) => card(title!)!.querySelectorAll('rad-form-input-select').length)).toEqual([
      0, 1, 1, 0, 1,
    ]);
    for (const name of cardsWithYears) {
      const select = (await yearSelect(fixture, name))!;
      expect(await select.getValueText()).toBe('Year');
      await select.open();
      const options = await select.getOptions();
      expect(await Promise.all(options.map((option) => option.getText()))).toEqual(['Year', '2026', '2025', '2024']);
      await select.close();
    }
  });

  // Task 92, AC-16, and task 96, AC-5
  it('changes the year of one card only', async () => {
    const { fixture, settle } = open([2024, 2025, 2026]);
    answerAll();
    await settle();

    await pickYear(fixture, '2025', cardsWithYears[0]);
    // `verify` finds any other request.
    httpTesting.expectOne('/api/progress/volumes?today=2026-12-17&year=2025').flush(squatVolumes);
    await settle();

    const picked = await Promise.all(
      cardsWithYears.map(async (name) => (await yearSelect(fixture, name))!.getValueText()),
    );
    expect(picked).toEqual(['2025', 'Year', 'Year']);
  });

  // Task 92, AC-19
  it.each([
    { name: 'an empty list of years', years: [] },
    { name: "a list of years that can't be loaded", years: null },
  ])('has no select with $name, and the charts work', async ({ years }) => {
    const { fixture, settle, titles, card } = open(years);
    answerAll();
    await settle();

    expect(await yearSelect(fixture)).toBeNull();
    expect(titles()).toHaveLength(5);
    expect(titles().map((title) => card(title!)!.querySelector('[role="alert"]'))).toEqual(Array(5).fill(null));
  });

  // Task 92, AC-19
  it('keeps the years while those of a new day load, and when they fail', async () => {
    const { fixture, settle, untilAsked } = open([2025, 2026]);
    answerAll();
    await settle();

    vi.setSystemTime(thursday.getTime() + 86_400_000);
    document.dispatchEvent(new Event('visibilitychange'));
    await untilAsked();
    const select = '[role="combobox"]';
    const selects = () => (fixture.nativeElement as HTMLElement).querySelectorAll(select).length;
    expect(selects()).toBe(3);
    expectYearList('2026-12-18').flush(null, serverError);
    answerAll('2026-12-18');
    expectSessionVolumes('2026-12-18').flush(noSessions);
    await settle();
    expect(selects()).toBe(3);
  });
});
