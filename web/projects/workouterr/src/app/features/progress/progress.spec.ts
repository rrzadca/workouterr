import { HttpTestingController } from '@angular/common/http/testing';
import { DeferBlockBehavior, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  DistanceChartResponse,
  ExerciseResponse,
  PersonalRecordResponse,
  RecordResponse,
  VolumeChartResponse,
} from '@workouterr/api-client';
import { configurePageTests, screenOf, thursday } from '../../core/testing/page.testing';
import { Progress } from './progress';

const squat: ExerciseResponse = {
  id: '0c1d2e3f-0000-4000-8000-000000000001',
  name: 'Squat',
  description: null,
  metrics: 'WEIGHT_REPS',
  weightStep: 2.5,
  timeStepSeconds: null,
  perSide: false,
  muscleGroups: ['LEGS'],
  isArchived: false,
  isUsed: true,
};
const plank: ExerciseResponse = {
  ...squat,
  id: '0c1d2e3f-0000-4000-8000-000000000002',
  name: 'Plank',
  metrics: 'TIME',
  weightStep: null,
  timeStepSeconds: 5,
  muscleGroups: ['CORE'],
};
const oldPullUp: ExerciseResponse = {
  ...squat,
  id: '0c1d2e3f-0000-4000-8000-000000000004',
  name: 'Pull-up',
  metrics: 'REPS',
  weightStep: null,
  muscleGroups: ['BACK'],
  isArchived: true,
};

const record = (values: Partial<RecordResponse>): RecordResponse => ({
  sessionId: '5e5e5e5e-0000-4000-8000-000000000002',
  startedAt: '2026-11-09T17:00:00Z',
  timeZone: 'Europe/Warsaw',
  weight: null,
  reps: null,
  timeSeconds: null,
  ...values,
});
const squatRecord: PersonalRecordResponse = { exerciseId: squat.id, record: record({ weight: 72.5, reps: 3 }) };
const squatVolumes: VolumeChartResponse = {
  lines: [
    {
      exerciseId: squat.id,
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
  const expectDistances = (chart: 'bike' | 'on-foot', today = '2026-12-17', period = 'THREE_MONTHS') =>
    httpTesting.expectOne(`/api/progress/distances/${chart}?today=${today}&period=${period}`);
  function answerDistances(bike = noDistances, onFoot = noDistances, today?: string) {
    expectDistances('bike', today).flush(bike);
    expectDistances('on-foot', today).flush(onFoot);
  }
  const expectRecords = () => httpTesting.expectOne('/api/progress/records');
  const expectExercises = (archived: boolean) => httpTesting.expectOne(`/api/exercises?archived=${archived}`);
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
    return { ...screenOf(fixture), element, card, rows };
  }

  it('shows the volume chart, and every best record by name, archived exercises too', async () => {
    const { element, settle, rows } = open();
    expectChart().flush(squatVolumes);
    answerDistances();
    expectExercises(false).flush([squat, plank]);
    expectExercises(true).flush([oldPullUp]);
    expectRecords().flush([
      squatRecord,
      { exerciseId: plank.id, record: record({ timeSeconds: 75 }) },
      { exerciseId: oldPullUp.id, record: record({ reps: 12 }) },
    ]);
    await settle();

    expect([...element.querySelectorAll('h2')].map((title) => title.textContent?.trim())).toEqual([
      'Volume',
      'Personal records',
    ]);
    expect(rows('Volume', 'li')).toEqual(['Squat']);
    expect(rows('Personal records', 'li')).toEqual([
      'Plank 1:15 Nov 9, 2026',
      'Pull-up (archived) 12 reps Nov 9, 2026',
      'Squat 72.5 kg × 3 Nov 9, 2026',
    ]);
  });

  // Task 75, AC-13 and AC-16
  it('shows the distances of rides and of walks and runs between the two, and neither without any', async () => {
    const { element, settle, rows } = open();
    const titles = () => [...element.querySelectorAll('h2')].map((title) => title.textContent?.trim());
    expectChart().flush(squatVolumes);
    answerDistances(distancesOf('Ride'), distancesOf('Run', 'Walk'));
    expectExercises(false).flush([squat]);
    expectExercises(true).flush([]);
    expectRecords().flush([squatRecord]);
    await settle();

    expect(titles()).toEqual(['Volume', 'Bike distances', 'Walking and running distances', 'Personal records']);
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
      expectExercises(false).flush([squat]);
      expectExercises(true).flush([]);
      expectRecords().flush([squatRecord]);
      await settle();

      expect(card(title)?.querySelector('[role="alert"]')?.textContent).toContain("Couldn't load the chart.");
      for (const shown of ['Volume', other, 'Personal records']) {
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

  // Task 75, AC-17
  it('changes the period of one card only', async () => {
    const { settle, card, untilAsked } = open();
    expectChart().flush(squatVolumes);
    answerDistances(distancesOf('Ride'), distancesOf('Walk'));
    expectExercises(false).flush([squat]);
    expectExercises(true).flush([]);
    expectRecords().flush([squatRecord]);
    await settle();
    const checked = (title: string) =>
      [...card(title)!.querySelectorAll<HTMLInputElement>('input[type="radio"]')].map((radio) => radio.checked);

    card('Bike distances')!.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1].click();
    await untilAsked();
    // `verify` finds any other request.
    expectDistances('bike', '2026-12-17', 'ONE_YEAR').flush(distancesOf('Ride'));
    await settle();

    expect(checked('Bike distances')).toEqual([false, true, false]);
    expect(checked('Volume')).toEqual([true, false, false]);
    expect(checked('Walking and running distances')).toEqual([true, false, false]);
  });

  it('says when there are no personal records yet', async () => {
    const { settle, card } = open();
    expectChart().flush({ lines: [] });
    answerDistances();
    expectExercises(false).flush([squat]);
    expectExercises(true).flush([]);
    expectRecords().flush([]);
    await settle();

    expect(card('Personal records')?.textContent).toContain('No records yet.');
  });

  // AC-24
  it("says so on the chart's card alone when it can't be loaded, and asks only for it again", async () => {
    const { settle, rows, card, clickButton, untilAsked } = open();
    expectChart().flush(null, serverError);
    answerDistances();
    expectExercises(false).flush([squat]);
    expectExercises(true).flush([]);
    expectRecords().flush([squatRecord]);
    await settle();

    expect(card('Volume')?.querySelector('[role="alert"]')?.textContent).toContain("Couldn't load the chart.");
    expect(rows('Personal records', 'li')).toHaveLength(1);

    // The page isn't stable until the chart is answered, which the harness would wait for.
    void clickButton('Try again');
    await untilAsked();
    await untilAsked();
    expectChart().flush(squatVolumes);
    await settle();
    expect(card('Volume')?.querySelector('[role="alert"]')).toBeNull();
    expect(rows('Volume', 'li')).toEqual(['Squat']);
  });

  // AC-24
  it.each(['records', 'exercises'])(
    "says so on the records' card alone when its %s can't be loaded, and asks only for them again",
    async (failing) => {
      const { settle, rows, card, clickButton, untilAsked } = open();
      expectChart().flush(squatVolumes);
      answerDistances();
      expectExercises(true).flush([]);
      if (failing === 'records') {
        expectExercises(false).flush([squat]);
        expectRecords().flush(null, serverError);
      } else {
        expectExercises(false).flush(null, serverError);
        expectRecords().flush([squatRecord]);
      }
      await settle();

      expect(card('Personal records')?.querySelector('[role="alert"]')?.textContent).toContain(
        "Couldn't load your personal records.",
      );
      expect(rows('Volume', 'li')).toEqual(['Squat']);

      void clickButton('Try again');
      await untilAsked();
      await untilAsked();
      if (failing === 'records') {
        expectRecords().flush([squatRecord]);
      } else {
        expectExercises(false).flush([squat]);
      }
      await settle();
      expect(rows('Personal records', 'li')).toEqual(['Squat 72.5 kg × 3 Nov 9, 2026']);
    },
  );

  it('moves on to a new day when the page is shown again', async () => {
    const { settle, untilAsked } = open();
    expectChart().flush(squatVolumes);
    answerDistances();
    expectExercises(false).flush([squat]);
    expectExercises(true).flush([]);
    expectRecords().flush([]);
    await settle();

    vi.setSystemTime(thursday.getTime() + 86_400_000);
    document.dispatchEvent(new Event('visibilitychange'));
    await untilAsked();

    expectChart('2026-12-18').flush(squatVolumes);
    answerDistances(noDistances, noDistances, '2026-12-18');
    await settle();
  });
});
