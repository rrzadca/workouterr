import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { manualChangeDetection } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { RadFormInputRadioGroupHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-radio/testing';
import { RadFormInputSelectHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-select/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import type { ExerciseProgressResponse, ExerciseResponse, PersonalRecordResponse } from '@workouterr/api-client';
import english from '../../../../public/i18n/en.json';
import { appIcons } from '../../core/icons';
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
const farmersWalk: ExerciseResponse = {
  ...squat,
  id: '0c1d2e3f-0000-4000-8000-000000000005',
  name: "Farmer's walk",
  metrics: 'WEIGHT_TIME',
  weightStep: 2,
  timeStepSeconds: 5,
  muscleGroups: ['FOREARMS', 'CORE'],
};
const neverDone: ExerciseResponse = {
  ...squat,
  id: '0c1d2e3f-0000-4000-8000-000000000003',
  name: 'Lunge',
  isUsed: false,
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

// Two plank sessions in Warsaw, 2 and 9 November.
const plankProgress: ExerciseProgressResponse = {
  exerciseId: plank.id,
  metrics: 'TIME',
  points: [
    {
      sessionId: '5e5e5e5e-0000-4000-8000-000000000001',
      startedAt: '2026-11-02T17:00:00Z',
      timeZone: 'Europe/Warsaw',
      weight: null,
      reps: null,
      timeSeconds: 60,
      volume: null,
    },
    {
      sessionId: '5e5e5e5e-0000-4000-8000-000000000002',
      startedAt: '2026-11-09T17:00:00Z',
      timeZone: 'Europe/Warsaw',
      weight: null,
      reps: null,
      timeSeconds: 75,
      volume: null,
    },
  ],
  records: {
    best: {
      sessionId: '5e5e5e5e-0000-4000-8000-000000000002',
      startedAt: '2026-11-09T17:00:00Z',
      timeZone: 'Europe/Warsaw',
      weight: null,
      reps: null,
      timeSeconds: 75,
    },
    repMaxes: [],
  },
};
const squatProgress: ExerciseProgressResponse = {
  exerciseId: squat.id,
  metrics: 'WEIGHT_REPS',
  points: [
    { ...plankProgress.points[0], timeSeconds: null, weight: 70, reps: 5, volume: 1470 },
    { ...plankProgress.points[1], timeSeconds: null, weight: 72.5, reps: 3, volume: 652.5 },
  ],
  records: {
    best: { ...plankProgress.records.best!, timeSeconds: null, weight: 72.5, reps: 3 },
    repMaxes: [
      { ...plankProgress.records.best!, timeSeconds: null, weight: 72.5, reps: 3 },
      {
        ...plankProgress.records.best!,
        sessionId: plankProgress.points[0].sessionId,
        startedAt: plankProgress.points[0].startedAt,
        timeSeconds: null,
        weight: 70,
        reps: 5,
      },
    ],
  },
};
const farmersWalkProgress: ExerciseProgressResponse = {
  exerciseId: farmersWalk.id,
  metrics: 'WEIGHT_TIME',
  points: [
    { ...plankProgress.points[0], timeSeconds: 45, weight: 32 },
    { ...plankProgress.points[1], timeSeconds: 90, weight: 34.5 },
  ],
  records: { best: { ...plankProgress.records.best!, timeSeconds: 90, weight: 34.5 }, repMaxes: [] },
};
// The best record of each exercise done: the squat's and the plank's.
const personalRecords: PersonalRecordResponse[] = [
  { exerciseId: squat.id, record: squatProgress.records.best! },
  { exerciseId: plank.id, record: plankProgress.records.best! },
];

describe('Progress', () => {
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        TranslocoTestingModule.forRoot({
          langs: { en: english },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
          preloadLangs: true,
        }),
      ],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRadIcons(appIcons)],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
  });

  // The page with the exercises and the personal records loaded (none unless given); the first exercise's chart is
  // asked for but not answered.
  async function render(
    active: ExerciseResponse[],
    archived: ExerciseResponse[],
    records: PersonalRecordResponse[] = [],
  ) {
    const fixture = TestBed.createComponent(Progress);
    fixture.detectChanges();
    httpTesting.expectOne('/api/progress/records').flush(records);
    httpTesting
      .expectOne((request) => request.url === '/api/exercises' && request.params.get('archived') === 'false')
      .flush(active);
    httpTesting
      .expectOne((request) => request.url === '/api/exercises' && request.params.get('archived') === 'true')
      .flush(archived);
    await tick();

    const element = fixture.nativeElement as HTMLElement;
    const loader = TestbedHarnessEnvironment.loader(fixture);

    // Lets the chart's request go out, without waiting for its answer (`whenStable` would wait for it).
    async function tick() {
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
    }

    async function settle() {
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
      await fixture.whenStable();
    }

    // Each bar's name, as a screen reader reads it, left to right.
    function bars() {
      return [...element.querySelectorAll('app-progress-chart li button')]
        .map((bar) => bar.textContent?.replace(/\s+/g, ' ').trim())
        .reverse();
    }

    // The line under the chart.
    function shown() {
      return element.querySelector('[aria-live]')?.textContent?.replace(/\s+/g, ' ').trim();
    }

    // The records cards' text, by card title.
    function card(title: string) {
      const heading = [...element.querySelectorAll('rad-card h2')].find(
        (candidate) => candidate.textContent?.trim() === title,
      );
      return heading?.closest('rad-card') ?? null;
    }

    function rows(container: Element | null, selector: string) {
      return [...(container?.querySelectorAll(selector) ?? [])].map((row) =>
        row.textContent?.replace(/\s+/g, ' ').trim(),
      );
    }

    return { element, loader, tick, settle, bars, shown, card, rows };
  }

  it('offers the exercises done, archived ones too, by name, and charts the first', async () => {
    const { element, loader, settle, bars, shown } = await render([squat, neverDone, plank], [oldPullUp]);
    httpTesting.expectOne(`/api/progress/exercises/${plank.id}`).flush(plankProgress);
    await settle();

    const select = await loader.getHarness(RadFormInputSelectHarness);
    await select.open();
    const options = await select.getOptions();
    expect(await Promise.all(options.map((option) => option.getText()))).toEqual([
      'Plank',
      'Pull-up (archived)',
      'Squat',
    ]);
    await select.close();
    expect(element.querySelector('h2')?.textContent?.trim()).toBe('Plank');
    expect(element.textContent).toContain('Best set of each session · from all routines');
    // A time exercise has no volume to switch to.
    expect(await loader.getAllHarnesses(RadFormInputRadioGroupHarness)).toHaveLength(0);
    expect(bars()).toEqual(['Nov 2 1:00', 'Nov 9 1:15']);
    expect(shown()).toBe('Latest (Nov 9, 2026): 1:15');
  });

  it('shows a tapped bar’s session under the chart', async () => {
    const { element, settle, shown } = await render([plank], []);
    httpTesting.expectOne(`/api/progress/exercises/${plank.id}`).flush(plankProgress);
    await settle();

    const firstBar = [...element.querySelectorAll<HTMLButtonElement>('app-progress-chart li button')].at(-1);
    firstBar?.click();
    await settle();

    expect(firstBar?.getAttribute('aria-pressed')).toBe('true');
    expect(shown()).toBe('Nov 2, 2026: 1:00');
  });

  it('switches a weight exercise between its top set and its volume', async () => {
    const { element, loader, settle, bars, shown } = await render([squat], []);
    httpTesting.expectOne(`/api/progress/exercises/${squat.id}`).flush(squatProgress);
    await settle();

    expect(bars()).toEqual(['Nov 2 70 kg × 5', 'Nov 9 72.5 kg × 3']);
    expect(shown()).toBe('Latest (Nov 9, 2026): 72.5 kg × 3');

    await (await loader.getHarness(RadFormInputRadioGroupHarness)).checkRadio({ label: 'Volume' });
    await settle();

    expect(element.textContent).toContain('Volume: Σ weight × reps · from all routines');
    expect(bars()).toEqual(['Nov 2 1470 kg', 'Nov 9 652.5 kg']);
    expect(shown()).toBe('Latest (Nov 9, 2026): 652.5 kg');
  });

  it('charts another exercise when it is picked, from its top set', async () => {
    const { element, loader, tick, settle, bars } = await render([squat, plank], []);
    httpTesting.expectOne(`/api/progress/exercises/${plank.id}`).flush(plankProgress);
    await settle();

    const select = await loader.getHarness(RadFormInputSelectHarness);
    await select.open();
    // Picking asks for the chart, which a harness would wait for: change detection runs by hand instead.
    await manualChangeDetection(() => select.selectOption({ text: 'Squat' }));
    await tick();
    httpTesting.expectOne(`/api/progress/exercises/${squat.id}`).flush(squatProgress);
    await settle();

    expect(element.querySelector('h2')?.textContent?.trim()).toBe('Squat');
    expect(bars()).toEqual(['Nov 2 70 kg × 5', 'Nov 9 72.5 kg × 3']);
  });

  it('says when nothing has been done yet', async () => {
    const { element } = await render([neverDone], []);

    expect(element.textContent).toContain('Nothing to chart yet.');
  });

  it('says when the exercise has no logged set yet', async () => {
    const { element, settle } = await render([squat], []);
    httpTesting.expectOne(`/api/progress/exercises/${squat.id}`).flush({ ...squatProgress, points: [] });
    await settle();

    expect(element.textContent).toContain('No logged sets of this exercise yet.');
  });

  it('shows a weight exercise’s heaviest set and its rep-max table', async () => {
    const { settle, card, rows } = await render([squat], []);
    httpTesting.expectOne(`/api/progress/exercises/${squat.id}`).flush(squatProgress);
    await settle();

    const records = card('Exercise records');
    expect(records?.textContent?.replace(/\s+/g, ' ')).toContain('Heaviest weight 72.5 kg × 3 Nov 9, 2026');
    expect(rows(records, 'thead th')).toEqual(['Reps', 'Best weight', 'Date']);
    expect(rows(records, 'tbody tr')).toEqual(['3 72.5 kg Nov 9, 2026', '5 70 kg Nov 2, 2026']);
  });

  it('shows a time exercise’s longest set, with no rep-max table', async () => {
    const { settle, card } = await render([plank], []);
    httpTesting.expectOne(`/api/progress/exercises/${plank.id}`).flush(plankProgress);
    await settle();

    const records = card('Exercise records');
    expect(records?.textContent?.replace(/\s+/g, ' ')).toContain('Longest set 1:15 Nov 9, 2026');
    expect(records?.querySelector('table')).toBeNull();
  });

  it('charts a weight and time exercise’s top set with its time, and shows its heaviest set', async () => {
    const { element, settle, bars, card } = await render([farmersWalk], []);
    httpTesting.expectOne(`/api/progress/exercises/${farmersWalk.id}`).flush(farmersWalkProgress);
    await settle();

    expect(bars()).toEqual(['Nov 2 32 kg × 45 s', 'Nov 9 34.5 kg × 1:30']);
    expect(element.querySelector('rad-form-input-radio-group')).toBeNull();
    const records = card('Exercise records');
    expect(records?.textContent?.replace(/\s+/g, ' ')).toContain('Heaviest weight 34.5 kg × 1:30 Nov 9, 2026');
    expect(records?.querySelector('table')).toBeNull();
  });

  it('lists every exercise’s best record by name, archived ones too', async () => {
    const { settle, card, rows } = await render(
      [squat, plank],
      [oldPullUp],
      [
        ...personalRecords,
        { exerciseId: oldPullUp.id, record: { ...plankProgress.records.best!, timeSeconds: null, reps: 12 } },
      ],
    );
    httpTesting.expectOne(`/api/progress/exercises/${plank.id}`).flush(plankProgress);
    await settle();

    expect(rows(card('Personal records'), 'li')).toEqual([
      'Plank 1:15 Nov 9, 2026',
      'Pull-up (archived) 12 reps Nov 9, 2026',
      'Squat 72.5 kg × 3 Nov 9, 2026',
    ]);
  });

  it('says when there are no personal records yet', async () => {
    const { element, settle, card } = await render([squat], []);
    httpTesting
      .expectOne(`/api/progress/exercises/${squat.id}`)
      .flush({ ...squatProgress, points: [], records: { best: null, repMaxes: [] } });
    await settle();

    expect(card('Exercise records')).toBeNull();
    expect(element.textContent).toContain('No records yet.');
  });

  it('offers to load the personal records again when they fail', async () => {
    const fixture = TestBed.createComponent(Progress);
    fixture.detectChanges();
    httpTesting.expectOne('/api/progress/records').flush(null, { status: 500, statusText: 'Server Error' });
    httpTesting.expectOne((request) => request.params.get('archived') === 'false').flush([squat]);
    httpTesting.expectOne((request) => request.params.get('archived') === 'true').flush([]);
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    httpTesting.expectOne(`/api/progress/exercises/${squat.id}`).flush(squatProgress);
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.textContent).toContain("Couldn't load your personal records.");
    [...element.querySelectorAll<HTMLElement>('rad-button')]
      .find((button) => button.textContent?.includes('Try again'))
      ?.click();
    fixture.detectChanges();
    httpTesting.expectOne('/api/progress/records').flush(personalRecords);
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(element.textContent).toContain('Personal records');
    expect(element.textContent).not.toContain("Couldn't load your personal records.");
  });
});
