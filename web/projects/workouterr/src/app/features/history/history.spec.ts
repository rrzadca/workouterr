import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
import { RadDialogHarness } from '@rrzadca/radinf-ui/dialog/testing';
import { RadFormInputRadioGroupHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-radio/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import type { ExerciseResponse, SessionRequest, SessionResponse, SessionSummaryResponse } from '@workouterr/api-client';
import english from '../../../../public/i18n/en.json';
import { appIcons } from '../../core/icons';
import { ActivePlanService } from '../plans/active-plan';
import { SessionPreload } from '../session/services/session-preload';
import { History } from './history';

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
  id: '0c1d2e3f-0000-4000-8000-000000000003',
  name: 'Pull-up',
  metrics: 'REPS',
  weightStep: null,
  muscleGroups: ['BACK'],
  isArchived: true,
};

// Saturday 28 November 2026, 18:00 to 19:12 in Warsaw: squat (two sets logged of three, marked to increase), plank
// skipped, and an extra pull-up.
const legs: SessionResponse = {
  id: '5e5e5e5e-0000-4000-8000-000000000001',
  version: 3,
  startedAt: '2026-11-28T17:00:00Z',
  timeZone: 'Europe/Warsaw',
  finishedAt: '2026-11-28T18:12:00Z',
  routineId: '6e6e6e6e-0000-4000-8000-000000000001',
  routineName: 'Legs',
  planName: 'PPL',
  planEntryId: '7e7e7e7e-0000-4000-8000-000000000001',
  exercises: [
    {
      id: '1c1d2e3f-0000-4000-8000-000000000001',
      exerciseId: squat.id,
      exerciseName: 'Squat',
      kind: 'ROUTINE',
      routineEntryId: '2c1d2e3f-0000-4000-8000-000000000001',
      targetWeight: 40,
      targetReps: 10,
      targetTimeSeconds: null,
      mark: 'INCREASE',
      note: 'Deep.',
      sets: [
        {
          id: '3c1d2e3f-0000-4000-8000-000000000001',
          weight: 40,
          reps: 10,
          timeSeconds: null,
          loggedAt: '2026-11-28T17:10:00Z',
        },
        {
          id: '3c1d2e3f-0000-4000-8000-000000000002',
          weight: 40,
          reps: 8,
          timeSeconds: null,
          loggedAt: '2026-11-28T17:14:00Z',
        },
        { id: '3c1d2e3f-0000-4000-8000-000000000003', weight: 40, reps: 10, timeSeconds: null, loggedAt: null },
      ],
    },
    {
      id: '1c1d2e3f-0000-4000-8000-000000000002',
      exerciseId: plank.id,
      exerciseName: 'Plank',
      kind: 'ROUTINE',
      routineEntryId: '2c1d2e3f-0000-4000-8000-000000000002',
      targetWeight: null,
      targetReps: null,
      targetTimeSeconds: 45,
      mark: 'KEEP',
      note: null,
      sets: [],
    },
    {
      id: '1c1d2e3f-0000-4000-8000-000000000003',
      exerciseId: oldPullUp.id,
      exerciseName: 'Pull-up',
      kind: 'EXTRA',
      routineEntryId: null,
      targetWeight: null,
      targetReps: 8,
      targetTimeSeconds: null,
      mark: null,
      note: null,
      sets: [
        {
          id: '3c1d2e3f-0000-4000-8000-000000000004',
          weight: null,
          reps: 9,
          timeSeconds: null,
          loggedAt: '2026-11-28T18:00:00Z',
        },
      ],
    },
  ],
};

function summaryOf(session: SessionResponse, loggedSets: number, weightLifted: number): SessionSummaryResponse {
  return {
    id: session.id,
    version: session.version,
    startedAt: session.startedAt,
    timeZone: session.timeZone,
    finishedAt: session.finishedAt!,
    routineName: session.routineName,
    planName: session.planName,
    loggedSets,
    weightLifted,
  };
}

// Thursday 12 November, 45 minutes, outside a plan.
const push: SessionResponse = {
  ...legs,
  id: '5e5e5e5e-0000-4000-8000-000000000002',
  version: 1,
  startedAt: '2026-11-12T17:00:00Z',
  finishedAt: '2026-11-12T17:45:00Z',
  routineName: 'Push',
  planName: null,
  planEntryId: null,
  exercises: [],
};

// An element's texts, each trimmed and joined by one space (its spans sit side by side without one).
function words(element: Element) {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const texts: string[] = [];
  while (walker.nextNode()) {
    const text = walker.currentNode.textContent?.trim();
    if (text) {
      texts.push(text);
    }
  }
  return texts.join(' ').replace(/\s+/g, ' ');
}

describe('History', () => {
  let httpTesting: HttpTestingController;
  let refreshPreload: ReturnType<typeof vi.fn>;
  let reloadActivePlan: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-16T09:00:00Z') });
    refreshPreload = vi.fn(() => Promise.resolve(true));
    reloadActivePlan = vi.fn();
    TestBed.configureTestingModule({
      imports: [
        TranslocoTestingModule.forRoot({
          langs: { en: english },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
          preloadLangs: true,
        }),
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRadIcons(appIcons),
        { provide: SessionPreload, useValue: { refresh: refreshPreload } },
        { provide: ActivePlanService, useValue: { reload: reloadActivePlan } },
      ],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    vi.useRealTimers();
  });

  function expectExercises(archived: boolean) {
    return httpTesting.expectOne(
      (request) => request.url === '/api/exercises' && request.params.get('archived') === String(archived),
    );
  }

  // The page with both sessions listed and the latest (legs) shown.
  async function render() {
    const fixture = TestBed.createComponent(History);
    fixture.detectChanges();
    httpTesting.expectOne('/api/sessions').flush([summaryOf(legs, 3, 720), summaryOf(push, 0, 0)]);
    expectExercises(false).flush([plank, squat]);
    expectExercises(true).flush([oldPullUp]);
    await tick();
    httpTesting.expectOne(`/api/sessions/${legs.id}`).flush(legs);
    await settle();

    const element = fixture.nativeElement as HTMLElement;
    const documentLoader = TestbedHarnessEnvironment.documentRootLoader(fixture);

    // Lets a request the page makes go out, without waiting for its answer (`whenStable` would wait for it).
    async function tick() {
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
    }

    async function settle() {
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
      await fixture.whenStable();
    }

    // Each list row: the day, the routine, "Outside a plan" and the numbers, their texts joined by spaces.
    function rows() {
      return [...element.querySelectorAll('nav li button')].map((row) => words(row));
    }

    // Each exercise of the shown session, as one line of text.
    function exercises() {
      return [...element.querySelectorAll('section > ul > li')].map((item) =>
        item.textContent?.replace(/\s+/g, ' ').trim(),
      );
    }

    async function clickButton(text: string) {
      await (await documentLoader.getHarness(RadButtonHarness.with({ text }))).click();
      await tick();
    }

    return { fixture, element, documentLoader, tick, settle, rows, exercises, clickButton };
  }

  it("lists the finished sessions by month and shows the latest one's exercises", async () => {
    const { element, rows, exercises } = await render();

    expect(element.querySelectorAll('nav h2')[0].textContent?.trim()).toBe('November 2026');
    expect(rows()).toEqual(['28 Sat Legs 1 h 12 min · 3 sets · 720 kg', '12 Thu Push Outside a plan 45 min · 0 sets']);
    expect(element.querySelector('#history-session-title')?.textContent?.trim()).toBe('Legs');
    expect(element.textContent).toContain('Saturday, November 28, 2026 · 6:00 PM (Europe/Warsaw) · PPL');
    expect(exercises()).toEqual([
      'Squat Increase Target: 3 × 10 @ 40 kg 40 kg × 10 40 kg × 8 “Deep.”',
      'Plank Skipped',
      'Pull-up Extra Target: 1 × 8 9 reps',
    ]);
  });

  it('shows another session when it is picked', async () => {
    const { element, tick, settle } = await render();

    [...element.querySelectorAll<HTMLButtonElement>('nav li button')][1].click();
    await tick();
    httpTesting.expectOne(`/api/sessions/${push.id}`).flush(push);
    await settle();

    expect(element.querySelector('#history-session-title')?.textContent?.trim()).toBe('Push');
  });

  it('saves an edit with the shown version, then shows it and refreshes the prefill and the rotation', async () => {
    const { documentLoader, clickButton, tick, settle, exercises } = await render();

    await clickButton('Edit');
    const editor = await documentLoader.getHarness(RadDialogHarness);
    // Only what was done: the skipped plank isn't there.
    expect(await editor.getTitleText()).toBe('Edit session');
    const markGroups = await editor.getAllHarnesses(RadFormInputRadioGroupHarness);
    expect(markGroups).toHaveLength(1);
    await markGroups[0].checkRadio({ label: 'Decrease' });
    await (await editor.getHarness(RadButtonHarness.with({ ariaLabel: 'More: Set 2 of Squat, weight' }))).click();
    await clickButton('Save');

    const save = httpTesting.expectOne({ method: 'PUT', url: `/api/sessions/${legs.id}` });
    const request = save.request.body as SessionRequest;
    expect(request.version).toBe(3);
    expect(request.startedAt).toBe(legs.startedAt);
    expect(request.exercises[0].mark).toBe('DECREASE');
    expect(request.exercises[0].sets.map((set) => set.weight)).toEqual([40, 42.5, 40]);
    // The plank and the set not logged go back as they were.
    expect(request.exercises[1].sets).toEqual([]);
    expect(request.exercises[0].sets[2].loggedAt).toBeNull();
    const saved: SessionResponse = {
      ...legs,
      version: 4,
      exercises: [{ ...legs.exercises[0], mark: 'DECREASE' }, legs.exercises[1], legs.exercises[2]],
    };
    save.flush(saved);
    await tick();
    httpTesting.expectOne('/api/sessions').flush([summaryOf(saved, 3, 740), summaryOf(push, 0, 0)]);
    await settle();

    expect(exercises()[0]).toContain('Squat Decrease');
    expect(refreshPreload).toHaveBeenCalledWith({ afterChange: true });
    expect(reloadActivePlan).toHaveBeenCalled();
  });

  it("moves the start and the finish on the session's own clock", async () => {
    const { documentLoader, clickButton, tick, settle } = await render();

    await clickButton('Edit');
    const editor = await documentLoader.getHarness(RadDialogHarness);
    const [start, finish] = document.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]');
    expect([start.value, finish.value]).toEqual(['2026-11-28T18:00', '2026-11-28T19:12']);
    finish.value = '2026-11-28T19:30';
    finish.dispatchEvent(new Event('input'));
    await settle();
    await (await editor.getHarness(RadButtonHarness.with({ text: 'Save' }))).click();
    await tick();

    const request = httpTesting.expectOne({ method: 'PUT', url: `/api/sessions/${legs.id}` }).request
      .body as SessionRequest;
    // 19:30 in Warsaw in November is 18:30 UTC; the start, untouched, keeps its exact moment.
    expect(request.finishedAt).toBe('2026-11-28T18:30:00.000Z');
    expect(request.startedAt).toBe(legs.startedAt);
  });

  it('refuses a finish before the start', async () => {
    const { documentLoader, clickButton, settle } = await render();

    await clickButton('Edit');
    const editor = await documentLoader.getHarness(RadDialogHarness);
    const finish = document.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]')[1];
    finish.value = '2026-11-28T17:30';
    finish.dispatchEvent(new Event('input'));
    await settle();

    expect(await (await editor.getHarness(RadButtonHarness.with({ text: 'Save' }))).isDisabled()).toBe(true);
    expect(document.body.textContent).toContain("The finish can't be before the start");
  });

  it('after a 409, saves over the other version when asked', async () => {
    const { documentLoader, clickButton, tick, settle } = await render();
    await clickButton('Edit');
    const editor = await documentLoader.getHarness(RadDialogHarness);
    await (await editor.getHarness(RadFormInputRadioGroupHarness)).checkRadio({ label: 'Keep' });
    await clickButton('Save');

    const otherVersion = { ...legs, version: 5 };
    httpTesting.expectOne({ method: 'PUT', url: `/api/sessions/${legs.id}` }).flush(
      {
        status: 409,
        title: 'The session was saved since this version.',
        reason: 'STALE_VERSION',
        session: otherVersion,
      },
      { status: 409, statusText: 'Conflict' },
    );
    await settle();
    expect(document.body.textContent).toContain('The session was changed on another device since you opened it.');

    await clickButton('Save mine over it');
    const again = httpTesting.expectOne({ method: 'PUT', url: `/api/sessions/${legs.id}` });
    expect((again.request.body as SessionRequest).version).toBe(5);
    expect((again.request.body as SessionRequest).exercises[0].mark).toBe('KEEP');
    again.flush({ ...otherVersion, version: 6 });
    await tick();
    httpTesting.expectOne('/api/sessions').flush([summaryOf(legs, 3, 720), summaryOf(push, 0, 0)]);
    await settle();
  });

  it('deletes the session with the shown version and shows the next one', async () => {
    const { documentLoader, clickButton, tick, settle, rows, element } = await render();

    await clickButton('Delete');
    const dialog = await documentLoader.getHarness(RadDialogHarness);
    expect(await dialog.getTitleText()).toBe('Delete the session?');
    expect(document.body.textContent).toContain('Legs, Nov 28, 2026.');
    await (await dialog.getHarness(RadButtonHarness.with({ text: 'Delete' }))).click();
    await tick();
    const deletion = httpTesting.expectOne(
      (request) => request.method === 'DELETE' && request.url === `/api/sessions/${legs.id}`,
    );
    expect(deletion.request.params.get('version')).toBe('3');
    deletion.flush(null, { status: 204, statusText: 'No Content' });
    await tick();
    httpTesting.expectOne(`/api/sessions/${push.id}`).flush(push);
    await settle();

    expect(rows()).toEqual(['12 Thu Push Outside a plan 45 min · 0 sets']);
    expect(element.querySelector('#history-session-title')?.textContent?.trim()).toBe('Push');
    expect(refreshPreload).toHaveBeenCalledWith({ afterChange: true });
  });
});
