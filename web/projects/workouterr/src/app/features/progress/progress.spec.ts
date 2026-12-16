import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { manualChangeDetection } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { RadFormInputRadioGroupHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-radio/testing';
import { RadFormInputSelectHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-select/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import type { ExerciseProgressResponse, ExerciseResponse } from '@workouterr/api-client';
import english from '../../../../public/i18n/en.json';
import { appIcons } from '../../shared/icons';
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
};
const squatProgress: ExerciseProgressResponse = {
  exerciseId: squat.id,
  metrics: 'WEIGHT_REPS',
  points: [
    { ...plankProgress.points[0], timeSeconds: null, weight: 70, reps: 5, volume: 1470 },
    { ...plankProgress.points[1], timeSeconds: null, weight: 72.5, reps: 3, volume: 652.5 },
  ],
};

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

  // The page with the exercises loaded; the first exercise's chart is asked for but not answered.
  async function render(active: ExerciseResponse[], archived: ExerciseResponse[]) {
    const fixture = TestBed.createComponent(Progress);
    fixture.detectChanges();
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

    return { element, loader, tick, settle, bars, shown };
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
});
