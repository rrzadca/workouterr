import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import { type HttpRequest } from '@angular/common/http';
import type {
  ActivePlanResponse,
  RoutineResponse,
  SessionRequest,
  SessionStartResponse,
  SessionSummaryResponse,
} from '@workouterr/api-client';
import english from '../../../../public/i18n/en.json';
import { AuthService } from '../../core/auth/auth';
import { appIcons } from '../../core/icons';
import { startSession } from '../session/services/session-changes';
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
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), provideRadIcons(appIcons)],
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

  // The page as a logged-in user opens it: the active plan (none by default), the active routines, the finished
  // sessions (none by default) and the session in progress, with its start data. `weekFails`: only the sessions can't be had; `unreachable`:
  // nothing can.
  async function render(
    inProgress: unknown,
    {
      routines = [pushDay],
      activePlan = null,
      sessions = [],
      weekFails = false,
      unreachable = false,
    }: {
      routines?: RoutineResponse[];
      activePlan?: ActivePlanResponse | null;
      sessions?: SessionSummaryResponse[];
      weekFails?: boolean;
      unreachable?: boolean;
    } = {},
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
    const offline = new ProgressEvent('error');
    const answer = (request: Awaited<ReturnType<typeof nextRequest>>, flush: () => void) =>
      unreachable ? request.error(offline) : flush();
    const planRequest = await nextRequest('/api/plans/active');
    answer(planRequest, () =>
      activePlan ? planRequest.flush(activePlan) : planRequest.flush(null, { status: 204, statusText: 'No Content' }),
    );
    const routinesRequest = await nextRequest('/api/routines?archived=false');
    answer(routinesRequest, () => routinesRequest.flush(routines));
    const sessionsRequest = await nextRequest('/api/sessions');
    answer(sessionsRequest, () => (weekFails ? sessionsRequest.error(offline) : sessionsRequest.flush(sessions)));
    const inProgressRequest = await nextRequest('/api/sessions/in-progress');
    answer(inProgressRequest, () =>
      inProgress
        ? inProgressRequest.flush(inProgress)
        : inProgressRequest.flush(null, { status: 204, statusText: 'No Content' }),
    );
    if (inProgress && !unreachable) {
      // Its routine's start data: the previous numbers the session screen shows.
      (await nextRequest(`/api/sessions/start/${pushDay.id}`)).flush(pushDayStart);
    }
    await settle();
    await fixture.whenStable();
    return {
      fixture,
      element: fixture.nativeElement as HTMLElement,
      loader: TestbedHarnessEnvironment.loader(fixture),
    };
  }

  // Starts with the given button: the active plan is asked for again, then the routine's start data, and the session's
  // first save is answered; the request it sent.
  async function startWith(
    loader: ReturnType<typeof TestbedHarnessEnvironment.loader>,
    text: string,
    routine: RoutineResponse,
    activePlan: ActivePlanResponse,
  ) {
    await (await loader.getHarness(RadButtonHarness.with({ text }))).click();
    (await nextRequest('/api/plans/active')).flush(activePlan);
    (await nextRequest(`/api/sessions/start/${routine.id}`)).flush({ ...pushDayStart, routineId: routine.id });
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

    const body = await startWith(loader, 'Start session', pullDay, pushPull);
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

  it('says why a start failed, and stays on the page', async () => {
    const { fixture, element, loader } = await render(null, { routines: [pushDay, pullDay], activePlan: pushPull });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    await (await loader.getHarness(RadButtonHarness.with({ text: 'Start session' }))).click();
    (await nextRequest('/api/plans/active')).flush(pushPull);
    (await nextRequest(`/api/sessions/start/${pullDay.id}`)).flush(null, {
      status: 500,
      statusText: 'Internal Server Error',
    });
    await settle();
    await fixture.whenStable();

    httpTesting.expectNone(isSave);
    expect(navigate).not.toHaveBeenCalled();
    expect(element.querySelector('[role="alert"]')?.textContent).toContain(english.sessionStart.serverError);
    expect(element.textContent).toContain('Pull day');
  });

  const markedDays = (element: HTMLElement) =>
    [...element.querySelectorAll('app-week-card li')].filter((day) => day.textContent.includes('session finished'));

  it("shows the API's finished sessions on their day", async () => {
    const startedAt = new Date().toISOString();
    const finishedAt = new Date(Date.parse(startedAt) + 72 * 60_000).toISOString();
    const finished: SessionSummaryResponse = {
      id: '9e3f1a2b-0000-4000-8000-000000000001',
      version: 3,
      startedAt,
      timeZone: deviceTimeZone,
      finishedAt,
      routineName: 'Push day',
      planName: null,
      loggedSets: 1,
      weightLifted: 400,
    };

    const { element } = await render(null, { sessions: [finished] });

    const [today, ...others] = markedDays(element);
    expect(others).toEqual([]);
    expect(today.getAttribute('aria-current')).toBe('date');
    expect([...today.querySelectorAll('p')].map((line) => line.textContent)).toEqual([
      'Push day',
      '1 h 12 min',
      '1 set',
    ]);
  });

  it("shows the week without sessions when they can't be loaded, and the rest of the page", async () => {
    const { element } = await render(null, { weekFails: true });

    expect(element.querySelectorAll('app-week-card li')).toHaveLength(7);
    expect(markedDays(element)).toEqual([]);
    expect(element.textContent).toContain('No active plan');
  });

  it("offers to try again when the page can't be loaded, and loads it again", async () => {
    const { fixture, element, loader } = await render(null, { unreachable: true });
    expect(element.textContent).toContain(english.home.loadFailed);

    // Not awaited: the harness waits for the page to be stable, which the requests keep it from until answered.
    const clicking = (await loader.getHarness(RadButtonHarness.with({ text: english.home.tryAgain }))).click();
    (await nextRequest('/api/plans/active')).flush(pushPull);
    (await nextRequest('/api/routines?archived=false')).flush([pushDay, pullDay]);
    (await nextRequest('/api/sessions')).flush([]);
    // The session in progress is asked for again too: there is no copy on the device to fall back on.
    (await nextRequest('/api/sessions/in-progress')).flush(null, { status: 204, statusText: 'No Content' });
    await clicking;
    await settle();
    await fixture.whenStable();

    expect(element.textContent).not.toContain(english.home.loadFailed);
    expect(element.textContent).toContain('Pull day');
  });
});
