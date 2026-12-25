import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Location } from '@angular/common';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Component } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
import { RadDialogHarness } from '@rrzadca/radinf-ui/dialog/testing';
import { RadFormInputRadioGroupHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-radio/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import type {
  ActivityDetailsResponse,
  ActivitySummaryResponse,
  ExerciseResponse,
  SessionRequest,
  SessionResponse,
  SessionSummaryResponse,
} from '@workouterr/api-client';
import english from '../../../../public/i18n/en.json';
import polish from '../../../../public/i18n/pl.json';
import { LanguageService } from '../../core/i18n/language';
import { appIcons } from '../../core/icons';
import { ActivePlanService } from '../plans/active-plan';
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

function activityOf(id: string, name: string, startedAt: string, localDate: string): ActivitySummaryResponse {
  return {
    id,
    name,
    sport: 'Jazda',
    sportType: 'Ride',
    startedAt,
    localDate,
    distanceMeters: 34709,
    movingTimeSeconds: 5548,
  };
}

// Earliest first, as the API lists them. Between the two sessions; then a yoga class with nothing measured, later than
// both.
const ride = activityOf('9e9e9e9e-0000-4000-8000-000000000001', 'Loop', '2026-11-20T09:00:00Z', '2026-11-20');
const yoga: ActivitySummaryResponse = {
  ...activityOf('9e9e9e9e-0000-4000-8000-000000000002', 'Stretching', '2026-12-05T09:00:00Z', '2026-12-05'),
  sport: 'Yoga',
  sportType: 'Yoga',
  distanceMeters: 0,
  movingTimeSeconds: null,
};

function detailsOf(activity: ActivitySummaryResponse): ActivityDetailsResponse {
  return {
    id: activity.id,
    name: activity.name,
    sport: activity.sport,
    sportType: activity.sportType,
    source: 'STRAVA_ARCHIVE',
    localDate: activity.localDate,
    localStartTime: '10:00:00',
    distanceMeters: activity.distanceMeters,
    movingTimeSeconds: activity.movingTimeSeconds,
    elapsedTimeSeconds: null,
    elevationGainMeters: null,
    averageHeartRate: null,
    maxHeartRate: null,
    calories: null,
    commute: false,
  };
}

const sessionRows = ['28 Sat Legs 1 h 12 min · 3 sets · 720 kg', '12 Thu Push Outside a plan 45 min · 0 sets'];
const rideRow = '20 Fri Loop Ride · 34.7 km · 1 h 32 min';
const yogaRow = '5 Sat Stretching Yoga';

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

// The page the history is opened from.
@Component({ template: '' })
class PageBefore {}

describe('History', () => {
  let httpTesting: HttpTestingController;
  let reloadActivePlan: ReturnType<typeof vi.fn>;
  let scrollIntoView: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-16T09:00:00Z') });
    reloadActivePlan = vi.fn();
    // jsdom has none; a call's `this` is the element scrolled to.
    scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView as unknown as Element['scrollIntoView'];
    TestBed.configureTestingModule({
      imports: [
        TranslocoTestingModule.forRoot({
          langs: { en: english, pl: polish },
          translocoConfig: { availableLangs: ['en', 'pl'], defaultLang: 'en' },
          preloadLangs: true,
        }),
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: '', component: PageBefore },
          { path: 'history', component: History },
        ]),
        provideRadIcons(appIcons),
        { provide: ActivePlanService, useValue: { reload: reloadActivePlan } },
      ],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    // The device's copy of the language.
    localStorage.clear();
    vi.useRealTimers();
  });

  function expectExercises(archived: boolean) {
    return httpTesting.expectOne(
      (request) => request.url === '/api/exercises' && request.params.get('archived') === String(archived),
    );
  }

  interface Answers {
    sessions?: SessionSummaryResponse[] | 'fails';
    activities?: ActivitySummaryResponse[] | 'fails';
    exercises?: 'fails';
    // The entry the address names, reached from another page; without it, the page as the sidebar opens it.
    entry?: string;
  }

  const serverError = { status: 500, statusText: 'Server Error' };

  // The page once its four requests have been answered; by default both sessions, and no activities.
  async function open({
    sessions = [summaryOf(legs, 3, 720), summaryOf(push, 0, 0)],
    activities = [],
    exercises,
    entry,
  }: Answers = {}) {
    const fixture = entry === undefined ? TestBed.createComponent(History) : await fixtureAt(entry);
    fixture.detectChanges();
    const answer = (url: string, body: object[] | 'fails') => {
      const request = httpTesting.expectOne(url);
      if (body === 'fails') {
        request.flush(null, serverError);
      } else {
        request.flush(body);
      }
    };
    answer('/api/sessions', sessions);
    answer('/api/activities', activities);
    if (exercises === 'fails') {
      expectExercises(false).flush(null, serverError);
    } else {
      expectExercises(false).flush([plank, squat]);
    }
    expectExercises(true).flush([oldPullUp]);
    return pageOf(fixture);
  }

  async function fixtureAt(entry: string): Promise<ComponentFixture<unknown>> {
    const harness = await RouterTestingHarness.create('/');
    await harness.navigateByUrl(`/history?entry=${entry}`);
    return harness.fixture;
  }

  // The page with both sessions listed and the latest (legs) shown.
  async function render() {
    const page = await open();
    await page.tick();
    httpTesting.expectOne(`/api/sessions/${legs.id}`).flush(legs);
    await page.settle();
    return page;
  }

  function pageOf(fixture: ComponentFixture<unknown>) {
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

    async function pick(name: string) {
      const row = [...element.querySelectorAll<HTMLButtonElement>('nav li button')].find((button) =>
        words(button).includes(name),
      );
      row!.click();
      await tick();
    }

    // These two click the element itself: a harness would wait for the request the click sends.
    async function filterBy(label: string) {
      const radio = [...element.querySelectorAll('rad-form-input-radio')].find((option) => words(option) === label);
      radio!.querySelector('input')!.click();
      await tick();
    }
    async function tryAgain() {
      const button = [...element.querySelectorAll('button')].find((candidate) => words(candidate) === 'Try again');
      button!.click();
      await tick();
    }

    // Answers the shown entry's own request, which must be the only one of its kind.
    async function answerSession(session: SessionResponse) {
      httpTesting.expectOne(`/api/sessions/${session.id}`).flush(session);
      await settle();
    }
    async function answerActivity(activity: ActivitySummaryResponse) {
      httpTesting.expectOne(`/api/activities/${activity.id}`).flush(detailsOf(activity));
      await settle();
    }

    return {
      fixture,
      element,
      documentLoader,
      tick,
      settle,
      rows,
      exercises,
      clickButton,
      pick,
      filterBy,
      tryAgain,
      answerSession,
      answerActivity,
      months: () => [...element.querySelectorAll('nav h2')].map((month) => month.textContent?.trim()),
      cardTitle: () => element.querySelector('section h2')?.textContent?.trim() ?? null,
      alerts: () => [...element.querySelectorAll('[role="alert"]')].map((alert) => alert.textContent?.trim()),
      markedRows: () => [...element.querySelectorAll('nav li button[aria-current="true"]')].map((row) => words(row)),
      scrolledTo: () => scrollIntoView.mock.contexts.map((row) => words(row as Element)),
      hasFilter: () => element.querySelector('rad-form-input-radio-group') !== null,
    };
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
    expect(reloadActivePlan).toHaveBeenCalled();
  });

  // Each listed row's icons: the drawing, and the text right after it.
  const rowIcons = (element: HTMLElement) =>
    [...element.querySelectorAll('nav li rad-icon')].map((icon) => ({
      paths: [...icon.querySelectorAll('path')].map((path) => path.getAttribute('d')),
      beside: icon.nextElementSibling?.textContent.trim(),
    }));

  it("shows the dumbbell before each session's routine, also for a user without activities", async () => {
    const { element, rows } = await render();

    expect(rowIcons(element)).toEqual([
      { paths: appIcons.dumbbell.paths, beside: 'Legs' },
      { paths: appIcons.dumbbell.paths, beside: 'Push' },
    ]);
    expect(rows()).toEqual(sessionRows);
  });

  describe('with stored activities', () => {
    it('lists them among the sessions, by month, and opens on the latest entry', async () => {
      const page = await open({ activities: [ride, yoga] });
      await page.tick();
      await page.answerActivity(yoga);

      expect(page.months()).toEqual(['December 2026', 'November 2026']);
      expect(page.rows()).toEqual([yogaRow, sessionRows[0], rideRow, sessionRows[1]]);
      expect(rowIcons(page.element)).toEqual([
        { paths: appIcons.activity.paths, beside: 'Stretching' },
        { paths: appIcons.dumbbell.paths, beside: 'Legs' },
        { paths: appIcons.bike.paths, beside: 'Loop' },
        { paths: appIcons.dumbbell.paths, beside: 'Push' },
      ]);
      expect(page.cardTitle()).toBe('Stretching');
      // Read only.
      expect(page.element.textContent).not.toContain('Edit');
      expect(page.element.textContent).not.toContain('Delete');
    });

    it('shows the next entry after a session is deleted, also when it is an activity', async () => {
      const page = await open({ activities: [ride] });
      await page.tick();
      await page.answerSession(legs);

      await page.clickButton('Delete');
      const dialog = await page.documentLoader.getHarness(RadDialogHarness);
      await (await dialog.getHarness(RadButtonHarness.with({ text: 'Delete' }))).click();
      await page.tick();
      httpTesting
        .expectOne((request) => request.method === 'DELETE' && request.url === `/api/sessions/${legs.id}`)
        .flush(null, { status: 204, statusText: 'No Content' });
      await page.tick();
      await page.answerActivity(ride);

      expect(page.rows()).toEqual([rideRow, sessionRows[1]]);
      expect(page.cardTitle()).toBe('Loop');
    });

    it("keeps an edited session's card when it is no longer the latest entry", async () => {
      const page = await open({ activities: [ride] });
      await page.tick();
      await page.answerSession(legs);

      await page.clickButton('Edit');
      const [start, finish] = document.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]');
      start.value = '2026-11-15T18:00';
      start.dispatchEvent(new Event('input'));
      finish.value = '2026-11-15T19:12';
      finish.dispatchEvent(new Event('input'));
      await page.settle();
      await page.clickButton('Save');
      const moved = { ...legs, version: 4, startedAt: '2026-11-15T17:00:00Z', finishedAt: '2026-11-15T18:12:00Z' };
      httpTesting.expectOne({ method: 'PUT', url: `/api/sessions/${legs.id}` }).flush(moved);
      await page.tick();
      httpTesting.expectOne('/api/sessions').flush([summaryOf(moved, 3, 720), summaryOf(push, 0, 0)]);
      await page.settle();

      expect(page.rows()[0]).toBe(rideRow);
      expect(page.cardTitle()).toBe('Legs');
    });

    it('filters the list to one kind and back, replacing an entry that is filtered out', async () => {
      const page = await open({ activities: [ride, yoga] });
      await page.tick();
      await page.answerActivity(yoga);

      await page.filterBy('Sessions');
      await page.answerSession(legs);
      expect(page.months()).toEqual(['November 2026']);
      expect(page.rows()).toEqual(sessionRows);
      expect(page.cardTitle()).toBe('Legs');

      // Back to all: the card on screen stays, though the yoga is the latest again.
      await page.filterBy('All');
      expect(page.rows()).toHaveLength(4);
      expect(page.cardTitle()).toBe('Legs');

      await page.filterBy('Activities');
      await page.answerActivity(yoga);
      expect(page.rows()).toEqual([yogaRow, rideRow]);
    });

    it('has no filter without activities', async () => {
      const page = await render();

      expect(page.hasFilter()).toBe(false);
      expect(page.rows()).toEqual(sessionRows);
    });

    it('says there are no sessions when there is nothing at all, without a filter', async () => {
      const page = await open({ sessions: [] });
      await page.tick();

      expect(page.element.textContent).toContain('No finished sessions yet.');
      expect(page.hasFilter()).toBe(false);
    });

    it('lists activities for a user without sessions, whose Sessions filter is empty', async () => {
      const page = await open({ sessions: [], activities: [ride] });
      await page.tick();
      await page.answerActivity(ride);
      expect(page.rows()).toEqual([rideRow]);

      await page.filterBy('Sessions');
      expect(page.rows()).toEqual([]);
      expect(page.element.textContent).toContain('No finished sessions yet.');
      expect(page.hasFilter()).toBe(true);
    });

    it('shows only the entry picked last, whatever answers late', async () => {
      const page = await open({ activities: [ride, yoga] });
      await page.tick();
      await page.answerActivity(yoga);

      await page.pick('Legs');
      expect(page.cardTitle()).toBeNull();
      const lateSession = httpTesting.expectOne(`/api/sessions/${legs.id}`);
      await page.pick('Loop');
      expect(lateSession.cancelled).toBe(true);
      expect(page.cardTitle()).toBeNull();
      const lateActivity = httpTesting.expectOne(`/api/activities/${ride.id}`);
      await page.pick('Stretching');
      expect(lateActivity.cancelled).toBe(true);
      const lateYoga = httpTesting.expectOne(`/api/activities/${yoga.id}`);
      expect(page.cardTitle()).toBeNull();
      await page.pick('Push');
      expect(lateYoga.cancelled).toBe(true);
      await page.answerSession(push);

      expect(page.cardTitle()).toBe('Push');
      expect(page.element.querySelectorAll('section')).toHaveLength(1);
    });
  });

  describe('when something fails to load', () => {
    it('lists the sessions when only the activities fail, and asks again only for those', async () => {
      const page = await open({ activities: 'fails' });
      await page.tick();
      await page.answerSession(legs);
      expect(page.alerts()).toEqual(["Couldn't load your activities. Only sessions are listed."]);
      expect(page.hasFilter()).toBe(false);
      expect(page.rows()).toEqual(sessionRows);

      await page.tryAgain();
      // The notice and the list stay while it loads.
      expect(page.alerts()).toHaveLength(1);
      expect(page.rows()).toEqual(sessionRows);
      httpTesting.expectOne('/api/activities').flush([yoga]);
      await page.settle();

      expect(page.alerts()).toEqual([]);
      expect(page.hasFilter()).toBe(true);
      expect(page.rows()).toEqual([yogaRow, ...sessionRows]);
      // The card on screen stays, though a later entry has arrived.
      expect(page.cardTitle()).toBe('Legs');
    });

    it('lists the activities when only the sessions fail, and asks again only for those', async () => {
      const page = await open({ sessions: 'fails', activities: [ride] });
      await page.tick();
      await page.answerActivity(ride);
      expect(page.alerts()).toEqual(["Couldn't load your sessions. Only activities are listed."]);
      expect(page.hasFilter()).toBe(false);
      expect(page.rows()).toEqual([rideRow]);

      await page.tryAgain();
      httpTesting.expectOne('/api/sessions').flush([summaryOf(legs, 3, 720)]);
      await page.settle();

      expect(page.alerts()).toEqual([]);
      expect(page.rows()).toEqual([sessionRows[0], rideRow]);
      expect(page.cardTitle()).toBe('Loop');
    });

    it('counts failed exercises as failed sessions, and asks again only for the exercises', async () => {
      const page = await open({ activities: [ride], exercises: 'fails' });
      await page.tick();
      await page.answerActivity(ride);
      expect(page.alerts()).toEqual(["Couldn't load your sessions. Only activities are listed."]);
      expect(page.rows()).toEqual([rideRow]);

      await page.tryAgain();
      expectExercises(false).flush([plank, squat]);
      await page.settle();

      expect(page.rows()).toEqual([sessionRows[0], rideRow, sessionRows[1]]);
    });

    it("shows the page's error when both fail, and asks again for both", async () => {
      const page = await open({ sessions: 'fails', activities: 'fails' });
      await page.tick();
      expect(page.alerts()).toEqual(["Couldn't load your history."]);
      expect(page.element.querySelector('nav')).toBeNull();

      await page.tryAgain();
      httpTesting.expectOne('/api/sessions').flush([summaryOf(legs, 3, 720)]);
      httpTesting.expectOne('/api/activities').flush([]);
      await page.tick();
      await page.answerSession(legs);

      expect(page.alerts()).toEqual([]);
      expect(page.cardTitle()).toBe('Legs');
    });

    it("shows the page's error when the sessions fail and there are no activities", async () => {
      const page = await open({ sessions: 'fails' });
      await page.tick();

      expect(page.alerts()).toEqual(["Couldn't load your history."]);
    });

    it('keeps loading while the activities do, even when the sessions have failed', async () => {
      const fixture = TestBed.createComponent(History);
      fixture.detectChanges();
      httpTesting.expectOne('/api/sessions').flush(null, serverError);
      expectExercises(false).flush([squat]);
      expectExercises(true).flush([]);
      const page = pageOf(fixture);
      await page.tick();
      expect(page.element.querySelector('rad-spinner')).not.toBeNull();
      expect(page.alerts()).toEqual([]);

      httpTesting.expectOne('/api/activities').flush([ride]);
      await page.tick();
      await page.answerActivity(ride);
      expect(page.rows()).toEqual([rideRow]);
    });

    it('waits for both before listing anything', async () => {
      const fixture = TestBed.createComponent(History);
      fixture.detectChanges();
      const activities = httpTesting.expectOne('/api/activities');
      httpTesting.expectOne('/api/sessions').flush([summaryOf(legs, 3, 720)]);
      expectExercises(false).flush([squat]);
      expectExercises(true).flush([]);
      const page = pageOf(fixture);
      await page.tick();
      expect(page.element.querySelector('rad-spinner')).not.toBeNull();
      expect(page.element.querySelector('nav')).toBeNull();

      activities.flush([]);
      await page.tick();
      await page.answerSession(legs);
      expect(page.rows()).toEqual([sessionRows[0]]);
    });
  });

  describe('opened at an entry', () => {
    const address = () => TestBed.inject(Location).path();
    const notFound = 'This entry is no longer in your history.';
    const unknownId = '5e5e5e5e-0000-4000-8000-00000000dead';

    async function confirmDelete(page: Awaited<ReturnType<typeof open>>, session: SessionResponse) {
      await page.clickButton('Delete');
      const dialog = await page.documentLoader.getHarness(RadDialogHarness);
      await (await dialog.getHarness(RadButtonHarness.with({ text: 'Delete' }))).click();
      await page.tick();
      httpTesting
        .expectOne((request) => request.method === 'DELETE' && request.url === `/api/sessions/${session.id}`)
        .flush(null, { status: 204, statusText: 'No Content' });
      await page.tick();
    }

    it("shows a session that isn't the latest, its row marked and scrolled to", async () => {
      const page = await open({ entry: push.id, activities: [ride, yoga] });
      await page.tick();
      await page.answerSession(push);

      expect(page.cardTitle()).toBe('Push');
      expect(page.markedRows()).toEqual([sessionRows[1]]);
      expect(page.scrolledTo()).toEqual([sessionRows[1]]);
    });

    it("shows an activity that isn't the latest, its row marked and scrolled to", async () => {
      const page = await open({ entry: ride.id, activities: [ride, yoga] });
      await page.tick();
      await page.answerActivity(ride);

      expect(page.cardTitle()).toBe('Loop');
      expect(page.markedRows()).toEqual([rideRow]);
      expect(page.scrolledTo()).toEqual([rideRow]);
    });

    it('without an entry in the address, opens on the latest and scrolls nowhere', async () => {
      const page = await render();

      expect(page.cardTitle()).toBe('Legs');
      expect(page.markedRows()).toEqual([sessionRows[0]]);
      expect(page.scrolledTo()).toEqual([]);
    });

    it.each([
      { what: 'an ID nothing has', entry: unknownId },
      { what: "something that isn't an ID", entry: 'legs' },
      { what: 'an empty value', entry: '' },
    ])('says the entry is no longer there for $what, until another is picked', async ({ entry }) => {
      const page = await open({ entry, activities: [ride] });
      await page.settle();

      // No details are asked for: `verify` after each test fails on a request left unanswered.
      expect(page.alerts()).toEqual([notFound]);
      expect(page.cardTitle()).toBeNull();
      expect(page.markedRows()).toEqual([]);
      expect(page.rows()).toHaveLength(3);
      expect(page.scrolledTo()).toEqual([]);

      // The filter changes the list, not what was asked for.
      await page.filterBy('Sessions');
      expect(page.alerts()).toEqual([notFound]);

      await page.pick('Push');
      await page.answerSession(push);
      expect(page.alerts()).toEqual([]);
      expect(page.cardTitle()).toBe('Push');
    });

    it('says so in Polish', async () => {
      await TestBed.inject(LanguageService).use('pl');
      const page = await open({ entry: unknownId });
      await page.settle();

      expect(page.alerts()).toEqual(['Tego wpisu nie ma już w Twojej historii.']);
    });

    it('shows only the empty message when there is nothing in the history', async () => {
      const page = await open({ entry: unknownId, sessions: [] });
      await page.settle();

      expect(page.alerts()).toEqual([]);
      expect(page.element.textContent).toContain('No finished sessions yet.');
    });

    it("shows the latest of what loaded while the entry's kind failed, then the entry after Try again", async () => {
      const page = await open({ entry: ride.id, activities: 'fails' });
      await page.tick();
      await page.answerSession(legs);
      expect(page.alerts()).toEqual(["Couldn't load your activities. Only sessions are listed."]);
      expect(page.cardTitle()).toBe('Legs');
      expect(page.scrolledTo()).toEqual([]);

      await page.tryAgain();
      httpTesting.expectOne('/api/activities').flush([ride, yoga]);
      await page.tick();
      await page.answerActivity(ride);

      expect(page.alerts()).toEqual([]);
      expect(page.cardTitle()).toBe('Loop');
      expect(page.scrolledTo()).toEqual([rideRow]);
    });

    it('keeps the entry picked meanwhile after Try again', async () => {
      const page = await open({ entry: ride.id, activities: 'fails' });
      await page.tick();
      await page.answerSession(legs);
      await page.pick('Push');
      await page.answerSession(push);

      await page.tryAgain();
      httpTesting.expectOne('/api/activities').flush([ride, yoga]);
      await page.settle();

      expect(page.cardTitle()).toBe('Push');
      expect(page.scrolledTo()).toEqual([]);
    });

    it("keeps a session edited while the entry's kind failed", async () => {
      const page = await open({ entry: ride.id, activities: 'fails' });
      await page.tick();
      await page.answerSession(legs);

      await page.clickButton('Edit');
      const editor = await page.documentLoader.getHarness(RadDialogHarness);
      await (await editor.getHarness(RadFormInputRadioGroupHarness)).checkRadio({ label: 'Keep' });
      await page.clickButton('Save');
      const saved = { ...legs, version: 4 };
      httpTesting.expectOne({ method: 'PUT', url: `/api/sessions/${legs.id}` }).flush(saved);
      await page.tick();
      // Another session is the latest by now.
      const later = { ...summaryOf(push, 0, 0), startedAt: '2026-12-01T17:00:00Z', finishedAt: '2026-12-01T18:00:00Z' };
      httpTesting.expectOne('/api/sessions').flush([later, summaryOf(saved, 3, 720)]);
      await page.settle();

      expect(page.cardTitle()).toBe('Legs');
    });

    it('names the picked entry in the address, without a step in Back and without scrolling', async () => {
      const page = await open({ entry: push.id, activities: [ride] });
      await page.tick();
      await page.answerSession(push);
      scrollIntoView.mockClear();

      await page.pick('Loop');
      await page.answerActivity(ride);
      expect(address()).toBe(`/history?entry=${ride.id}`);
      await page.pick('Legs');
      await page.answerSession(legs);
      expect(address()).toBe(`/history?entry=${legs.id}`);
      expect(page.scrolledTo()).toEqual([]);

      TestBed.inject(Location).back();
      await page.settle();
      // Angular writes the start page's address without its slash.
      expect(address()).toBe('');
    });

    it('names the next entry in the address after the shown session is deleted, and none after the last', async () => {
      const page = await open({ entry: legs.id });
      await page.tick();
      await page.answerSession(legs);

      await confirmDelete(page, legs);
      await page.answerSession(push);
      expect(page.cardTitle()).toBe('Push');
      expect(address()).toBe(`/history?entry=${push.id}`);

      await confirmDelete(page, push);
      await page.settle();
      expect(page.element.textContent).toContain('No finished sessions yet.');
      expect(address()).toBe('/history');

      TestBed.inject(Location).back();
      await page.settle();
      // Angular writes the start page's address without its slash.
      expect(address()).toBe('');
    });
  });

  // Task 89, AC-4
  describe('the footer', () => {
    // Last in the page's column, so under the list and the card and outside what scrolls.
    function expectFooterLast(page: HTMLElement) {
      const footers = page.querySelectorAll('app-page-footer');
      expect(footers).toHaveLength(1);
      expect(footers[0].closest('.overflow-y-auto')).toBeNull();
      expect(footers[0].parentElement?.lastElementChild).toBe(footers[0]);
      expect(footers[0].parentElement?.classList).toContain('h-full');
    }

    it('is under the list and the card', async () => {
      const { element } = await render();

      expect(element.querySelector('nav')).not.toBeNull();
      expectFooterLast(element);
    });

    it('is there while the history loads', async () => {
      const fixture = TestBed.createComponent(History);
      fixture.detectChanges();

      expectFooterLast(fixture.nativeElement as HTMLElement);
      httpTesting.expectOne('/api/sessions');
      httpTesting.expectOne('/api/activities');
      expectExercises(false);
      expectExercises(true);
    });

    it('is there without any entry', async () => {
      const page = await open({ sessions: [] });
      await page.settle();

      expect(page.element.textContent).toContain('No finished sessions yet.');
      expectFooterLast(page.element);
    });

    it("is there when the history can't be loaded", async () => {
      const page = await open({ sessions: 'fails' });
      await page.settle();

      expect(page.element.querySelector('[role="alert"]')).not.toBeNull();
      expectFooterLast(page.element);
    });
  });
});
