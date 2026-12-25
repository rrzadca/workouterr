import { HttpTestingController } from '@angular/common/http/testing';
import { DeferBlockBehavior, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  BikeYearsResponse,
  DistanceChartResponse,
  FitnessChartResponse,
  VolumeChartResponse,
} from '@workouterr/api-client';
import { configurePageTests, footerPlacesIn, screenOf, thursday } from '../../core/testing/page.testing';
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
    httpTesting.expectOne(`/api/progress/volumes?today=${today}&period=ONE_YEAR`);
  const expectDistances = (chart: 'bike' | 'on-foot', today = '2026-12-17', period = 'ONE_YEAR') =>
    httpTesting.expectOne(`/api/progress/distances/${chart}?today=${today}&period=${period}`);
  const expectYears = (today = '2026-12-17') =>
    httpTesting.expectOne(`/api/progress/distances/bike/years?today=${today}`);
  const expectFitness = (today = '2026-12-17', period = 'ONE_YEAR') =>
    httpTesting.expectOne(`/api/progress/fitness?today=${today}&period=${period}`);
  // And no fitness, whose card then isn't there.
  function answerDistances(bike = noDistances, onFoot = noDistances, today?: string, years = noYears) {
    expectFitness(today).flush(noFitness);
    expectYears(today).flush(years);
    expectDistances('bike', today).flush(bike);
    expectDistances('on-foot', today).flush(onFoot);
  }
  const serverError = { status: 500, statusText: 'Server Error' };

  function open() {
    const fixture = TestBed.createComponent(Progress);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const card = (title: string) =>
      [...element.querySelectorAll('section')].find(
        (section) => section.querySelector('h2')?.textContent?.trim() === title,
      );
    const rows = (title: string, selector: string) =>
      [...(card(title)?.querySelectorAll(selector) ?? [])].map((row) => row.textContent?.replace(/\s+/g, ' ').trim());
    const titles = () => [...element.querySelectorAll('h2')].map((title) => title.textContent?.trim());
    return { ...screenOf(fixture), card, rows, titles, footerPlaces: () => footerPlacesIn(element) };
  }

  // Task 76, AC-9: `verify` finds any request for the records or the exercises.
  it('shows the volume chart alone without any distance, and asks for no records', async () => {
    const { settle, rows, titles } = open();
    expectChart().flush(squatVolumes);
    answerDistances();
    await settle();

    expect(titles()).toEqual(['Volume']);
    expect(rows('Volume', 'li')).toEqual(['Squat']);
  });

  // Task 75, AC-13 and AC-16
  it('shows the distances of rides and of walks and runs under it', async () => {
    const { settle, rows, titles } = open();
    expectChart().flush(squatVolumes);
    answerDistances(distancesOf('Ride'), distancesOf('Run', 'Walk'));
    await settle();

    expect(titles()).toEqual(['Volume', 'Bike distances', 'Walking and running distances']);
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
      for (const shown of ['Volume', other]) {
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

    expect(titles()).toEqual(['Volume', 'Bike distances', 'Bike distance by year', 'Walking and running distances']);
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
    for (const other of ['Volume', 'Bike distances', 'Walking and running distances']) {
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

  // Task 75, AC-17; each opens on 1 year since task 78 (AC-26)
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
    expect(checked('Volume')).toEqual([false, true]);
    expect(checked('Walking and running distances')).toEqual([false, true]);
  });

  // Task 91, AC-18
  it('shows fitness, fatigue and form first, on 1 year, and changes its period alone', async () => {
    const { settle, card, titles, untilAsked } = open();
    const title = 'Fitness, fatigue and form';
    expectFitness().flush(oneDay);
    expectChart().flush(squatVolumes);
    expectYears().flush(noYears);
    expectDistances('bike').flush(noDistances);
    expectDistances('on-foot').flush(distancesOf('Walk'));
    await settle();
    expect(titles()).toEqual([title, 'Volume', 'Walking and running distances']);

    card(title)!.querySelectorAll<HTMLInputElement>('input[type="radio"]')[0].click();
    await untilAsked();
    // `verify` finds any other request.
    expectFitness('2026-12-17', 'THREE_MONTHS').flush(oneDay);
    await settle();
  });

  // Task 91, AC-23
  it("says so on the fitness card alone when it can't be loaded, and asks only for it again", async () => {
    const { settle, rows, card, clickButton, untilAsked } = open();
    const title = 'Fitness, fatigue and form';
    expectFitness().flush(null, serverError);
    expectChart().flush(squatVolumes);
    expectYears().flush(twoYears);
    expectDistances('bike').flush(distancesOf('Ride'));
    expectDistances('on-foot').flush(distancesOf('Walk'));
    await settle();

    expect(card(title)?.querySelector('[role="alert"]')?.textContent).toContain("Couldn't load the chart.");
    for (const other of ['Volume', 'Bike distances', 'Bike distance by year', 'Walking and running distances']) {
      expect(card(other)?.querySelector('[role="alert"]')).toBeNull();
      expect(rows(other, 'li')).toHaveLength(1);
    }

    void clickButton('Try again');
    await untilAsked();
    await untilAsked();
    expectFitness().flush(oneDay);
    await settle();
    expect(card(title)?.querySelector('[role="alert"]')).toBeNull();
    expect(rows(title, 'li')).toEqual(['Fitness', 'Fatigue', 'Form']);
  });

  // AC-24
  it("says so on the chart's card alone when it can't be loaded, and asks only for it again", async () => {
    const { settle, rows, card, clickButton, untilAsked } = open();
    expectChart().flush(null, serverError);
    answerDistances(distancesOf('Ride'));
    await settle();

    expect(card('Volume')?.querySelector('[role="alert"]')?.textContent).toContain("Couldn't load the chart.");
    expect(card('Bike distances')?.querySelector('[role="alert"]')).toBeNull();
    expect(rows('Bike distances', 'li')).toEqual(['Ride']);

    // The page isn't stable until the chart is answered, which the harness would wait for.
    void clickButton('Try again');
    await untilAsked();
    await untilAsked();
    expectChart().flush(squatVolumes);
    await settle();
    expect(card('Volume')?.querySelector('[role="alert"]')).toBeNull();
    expect(rows('Volume', 'li')).toEqual(['Squat']);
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
    answerDistances(noDistances, noDistances, '2026-12-18');
    await settle();
  });

  // Task 89, AC-4
  it('has the footer last in its scrolling box', async () => {
    const { settle, footerPlaces } = open();
    expectChart().flush(squatVolumes);
    answerDistances();
    await settle();

    expect(footerPlaces()).toEqual(['last in the scrolling box']);
  });
});
