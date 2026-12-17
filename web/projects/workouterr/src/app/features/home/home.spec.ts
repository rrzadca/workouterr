import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
import { RadDialogHarness } from '@rrzadca/radinf-ui/dialog/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import { type HttpRequest } from '@angular/common/http';
import type {
  ActivePlanResponse,
  ExerciseResponse,
  RoutineResponse,
  SessionPreloadResponse,
  SessionRequest,
  SessionStartResponse,
} from '@workouterr/api-client';
import english from '../../../../public/i18n/en.json';
import { FakeSwUpdate, provideFakeSwUpdate } from '../../core/app-update/fake-sw-update';
import { AuthService } from '../../core/auth/auth';
import { OfflineStore } from '../../core/offline/offline-store';
import { appIcons } from '../../core/icons';
import { startSession } from '../session/services/session-changes';
import { SessionPreload } from '../session/services/session-preload';
import { Home } from './home';

const pushDay: RoutineResponse = {
  id: '7a1c2b3d-0000-4000-8000-000000000001',
  name: 'Push day',
  description: null,
  isArchived: false,
  entries: [
    {
      id: '7a1c2b3d-0000-4000-8000-0000000000e1',
      exerciseId: '1d0c7a52-0b8e-4a55-9b3e-5b1f8f0a1a01',
      sets: 3,
      restSeconds: 120,
      repLadder: [8, 10, 12],
    },
  ],
};
const pushDayStart: SessionStartResponse = {
  routineId: pushDay.id,
  routineName: pushDay.name,
  entries: [
    {
      routineEntryId: pushDay.entries[0].id,
      exerciseId: pushDay.entries[0].exerciseId,
      exerciseName: 'Bench press',
      metrics: 'WEIGHT_REPS',
      sets: 3,
      restSeconds: 120,
      targetWeight: 40,
      targetReps: 10,
      targetTimeSeconds: null,
      previous: null,
    },
  ],
};

const benchPress: ExerciseResponse = {
  id: pushDay.entries[0].exerciseId,
  name: 'Bench press',
  description: null,
  metrics: 'WEIGHT_REPS',
  weightStep: 2.5,
  timeStepSeconds: null,
  perSide: false,
  muscleGroups: ['CHEST'],
  isArchived: false,
};
const userId = '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e01';

const pullDay: RoutineResponse = { ...pushDay, id: '7a1c2b3d-0000-4000-8000-000000000002', name: 'Pull day' };
// Push → Pull, last done Push: Pull is next.
const pushPull: ActivePlanResponse = {
  plan: {
    id: '5c1d0a2e-0000-4000-8000-000000000001',
    name: 'Push / Pull',
    description: null,
    isActive: true,
    isArchived: false,
    entries: [
      { id: '5c1d0a2e-0000-4000-8000-0000000000b1', routineId: pushDay.id },
      { id: '5c1d0a2e-0000-4000-8000-0000000000b2', routineId: pullDay.id },
    ],
  },
  rotation: {
    planId: '5c1d0a2e-0000-4000-8000-000000000001',
    nextEntryId: '5c1d0a2e-0000-4000-8000-0000000000b2',
    choices: [
      { routineId: pullDay.id, planEntryId: '5c1d0a2e-0000-4000-8000-0000000000b2' },
      { routineId: pushDay.id, planEntryId: '5c1d0a2e-0000-4000-8000-0000000000b1' },
    ],
    lastSession: null,
  },
};

describe('Home', () => {
  let httpTesting: HttpTestingController;
  let serviceWorker: FakeSwUpdate;

  beforeEach(() => {
    // jsdom has no matchMedia; ThemeService (behind the account settings the rest timer reads) asks it the system theme.
    window.matchMedia = vi.fn(() => ({
      matches: false,
      addEventListener: vi.fn(),
    })) as unknown as typeof window.matchMedia;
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
        provideRouter([]),
        provideRadIcons(appIcons),
        provideFakeSwUpdate((serviceWorker = new FakeSwUpdate())),
      ],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  // fake-indexeddb answers on timers too: a little longer than a tick.
  const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

  // The next request the filter matches, once the IndexedDB reads before it are done.
  async function nextRequest(match: string | ((request: HttpRequest<unknown>) => boolean)) {
    const matches =
      typeof match === 'string' ? (request: HttpRequest<unknown>) => request.urlWithParams === match : match;
    for (let attempt = 0; attempt < 50; attempt++) {
      const found = httpTesting.match(matches);
      if (found.length > 0) {
        return found[0];
      }
      await settle();
    }
    throw new Error(`No request for ${String(match)}.`);
  }

  const isSave = (request: HttpRequest<unknown>) => request.method === 'PUT';

  function preloadOf(routines: RoutineResponse[], activePlan: ActivePlanResponse | null): SessionPreloadResponse {
    return { routines, exercises: [benchPress], activePlan, history: [] };
  }

  // The page as a logged-in user opens it: the preload (routines, the active plan, none by default) and the session in
  // progress. `offline`: the preload can't be had, and the page shows the one this device kept.
  async function render(
    inProgress: unknown,
    {
      routines = [pushDay],
      activePlan = null,
      offline = false,
    }: { routines?: RoutineResponse[]; activePlan?: ActivePlanResponse | null; offline?: boolean } = {},
  ) {
    const loggingIn = TestBed.inject(AuthService).loadCurrentUser();
    httpTesting.expectOne('/api/auth/me').flush({ id: userId, email: 'me@example.com' });
    await loggingIn;
    const fixture = TestBed.createComponent(Home);
    fixture.detectChanges();
    // Logged in, the account's settings load too (the rest timer reads them).
    httpTesting
      .expectOne('/api/settings')
      .flush({ displayName: null, theme: null, restTimerSound: true, language: 'en' });
    const preloadRequest = await nextRequest('/api/sessions/preload');
    if (offline) {
      preloadRequest.error(new ProgressEvent('error'));
    } else {
      preloadRequest.flush(preloadOf(routines, activePlan));
    }
    const inProgressRequest = await nextRequest('/api/sessions/in-progress');
    if (offline) {
      inProgressRequest.error(new ProgressEvent('error'));
    } else if (inProgress) {
      inProgressRequest.flush(inProgress);
    } else {
      inProgressRequest.flush(null, { status: 204, statusText: 'No Content' });
    }
    await settle();
    await fixture.whenStable();
    return {
      fixture,
      element: fixture.nativeElement as HTMLElement,
      loader: TestbedHarnessEnvironment.loader(fixture),
      documentLoader: TestbedHarnessEnvironment.documentRootLoader(fixture),
    };
  }

  // Starts with the given button and answers the session's first save; the request it sent.
  async function startWith(
    loader: ReturnType<typeof TestbedHarnessEnvironment.loader>,
    text: string,
    routine: RoutineResponse,
  ) {
    await (await loader.getHarness(RadButtonHarness.with({ text }))).click();
    const save = await nextRequest(isSave);
    const body = save.request.body as SessionRequest;
    expect(body.routineId).toBe(routine.id);
    save.flush({
      ...startSession({ ...pushDayStart, routineId: routine.id }, body.startedAt, body.timeZone),
      version: 1,
    });
    await settle();
    return body;
  }

  it("suggests the active plan's next routine, and starts it for its plan entry", async () => {
    const { element, loader } = await render(null, { routines: [pushDay, pullDay], activePlan: pushPull });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    const suggestion = element.querySelector('section[aria-label="Next in plan · Push / Pull"]');
    expect(suggestion?.querySelector('h2')?.textContent).toContain('Pull day');
    expect(suggestion?.querySelector('[aria-current="step"]')?.textContent).toContain('Pull day');
    // Only the suggestion starts here: the other routines start from the routines page.
    expect(await loader.getAllHarnesses(RadButtonHarness.with({ text: 'Start' }))).toEqual([]);

    const body = await startWith(loader, 'Start session', pullDay);
    expect(body).toMatchObject({ routineId: pullDay.id, planEntryId: pushPull.rotation.nextEntryId });
    expect(navigate).toHaveBeenCalledWith(['/session']);
  });

  it('without an active plan, offers to set one or to pick a routine on the routines page', async () => {
    const { element, loader } = await render(null);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    expect(element.textContent).toContain('No active plan');
    expect(element.textContent).not.toContain('Push day');
    await (await loader.getHarness(RadButtonHarness.with({ text: 'Set a plan' }))).click();
    expect(navigate).toHaveBeenLastCalledWith(['/plans']);
    await (await loader.getHarness(RadButtonHarness.with({ text: 'Pick a routine' }))).click();
    expect(navigate).toHaveBeenLastCalledWith(['/routines']);
  });

  const deviceTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const inProgress = () => ({
    ...startSession(pushDayStart, new Date().toISOString(), deviceTimeZone),
    version: 2,
  });

  it('shows the session in progress to go back to, instead of the suggestion', async () => {
    const { element, loader } = await render(inProgress(), { routines: [pushDay, pullDay], activePlan: pushPull });

    expect(element.textContent).toContain('Session in progress');
    expect(element.textContent).toContain('0 of 3 sets logged');
    expect(await loader.getHarness(RadButtonHarness.with({ text: 'Back to session' }))).toBeTruthy();
    expect(element.textContent).not.toContain('Next in plan');
  });

  it('without a connection, shows the plan this device kept, says so, and starts the suggestion on the device', async () => {
    await TestBed.inject(OfflineStore).writePreload({ userId, preload: preloadOf([pushDay, pullDay], pushPull) });
    const { fixture, element, loader } = await render(null, { offline: true });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    expect(element.textContent).toContain('Offline');
    expect(element.textContent).toContain('Targets may be out of date');
    expect(element.textContent).toContain('Pull day');

    await (await loader.getHarness(RadButtonHarness.with({ text: 'Start session' }))).click();
    (await nextRequest(isSave)).error(new ProgressEvent('error'));
    await settle();
    await fixture.whenStable();

    expect(navigate).toHaveBeenCalledWith(['/session']);
  });

  it("shows a finished session on its day: the API's, or one this device finished, once when both have it", async () => {
    const markedDays = (element: HTMLElement) =>
      [...element.querySelectorAll('app-week-card li')].filter((day) => day.textContent.includes('session finished'));
    const startedAt = new Date().toISOString();
    const finishedAt = new Date(Date.parse(startedAt) + 72 * 60_000).toISOString();
    const session = { ...startSession(pushDayStart, startedAt, deviceTimeZone), version: 2, finishedAt };
    session.exercises[0].sets[0].loggedAt = startedAt;
    const { fixture, element } = await render(null);
    expect(element.querySelectorAll('app-week-card li')).toHaveLength(7);
    expect(markedDays(element)).toEqual([]);

    const preload = TestBed.inject(SessionPreload);
    await preload.addFinished(session, false);
    await fixture.whenStable();
    const [today, ...others] = markedDays(element);
    expect(others).toEqual([]);
    expect(today.getAttribute('aria-current')).toBe('date');
    expect([...today.querySelectorAll('p')].map((line) => line.textContent)).toEqual([
      'Push day',
      '1 h 12 min',
      '1 set',
    ]);

    // Not sent yet as far as this device knows, so it keeps its own, and shows it alone.
    const refreshing = preload.refresh();
    (await nextRequest('/api/sessions/preload')).flush({
      ...preloadOf([pushDay], null),
      recentSessions: [
        { id: session.id, startedAt, timeZone: deviceTimeZone, finishedAt, routineName: 'Push day', loggedSets: 1 },
      ],
    });
    await refreshing;
    await fixture.whenStable();
    expect(markedDays(element).map((day) => day.querySelectorAll('p').length)).toEqual([3]);

    // Then the API's is the one shown.
    await preload.dropFinished(session.id);
    await fixture.whenStable();
    expect(markedDays(element).map((day) => day.querySelector('p')?.textContent)).toEqual(['Push day']);
  });

  it('without a connection and nothing kept on this device, offers to try again', async () => {
    const { element } = await render(null, { offline: true });

    expect(element.textContent).toContain(english.home.loadFailed);
  });

  describe('a new build of the app', () => {
    it('is offered once the service worker has it, and "Later" keeps this one', async () => {
      const { fixture, documentLoader } = await render(null);
      expect(await documentLoader.getAllHarnesses(RadDialogHarness)).toEqual([]);

      serviceWorker.announceReady();
      await fixture.whenStable();
      const dialog = await documentLoader.getHarness(RadDialogHarness);
      expect(await dialog.getTitleText()).toBe('New version available');
      expect(await dialog.getText()).toContain('A new version of Workouterr is ready.');
      expect(await (await dialog.getHarness(RadButtonHarness.with({ text: 'Reload' }))).getIcon()).toBe('refresh-cw');

      await (await dialog.getHarness(RadButtonHarness.with({ text: 'Later' }))).click();
      await fixture.whenStable();

      expect(await documentLoader.getAllHarnesses(RadDialogHarness)).toEqual([]);
      expect(serviceWorker.updateChecks).toBe(0);
    });

    it('is offered only once per page load', async () => {
      const { fixture, documentLoader } = await render(null);
      serviceWorker.announceReady();
      await fixture.whenStable();
      // The harness's `close` presses Escape.
      await (await documentLoader.getHarness(RadDialogHarness)).close();
      fixture.destroy();

      // Back on the start page: it asks for the preload again (the session in progress is known already).
      const again = TestBed.createComponent(Home);
      (await nextRequest('/api/sessions/preload')).flush(preloadOf([pushDay], null));
      await settle();
      await again.whenStable();

      expect(await TestbedHarnessEnvironment.documentRootLoader(again).getAllHarnesses(RadDialogHarness)).toEqual([]);
    });

    it('is never offered while a session is in progress', async () => {
      const { fixture, documentLoader } = await render(inProgress());
      serviceWorker.announceReady();
      await fixture.whenStable();

      expect(await documentLoader.getAllHarnesses(RadDialogHarness)).toEqual([]);
    });
  });
});
