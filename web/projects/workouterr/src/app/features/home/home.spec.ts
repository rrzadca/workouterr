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
    // Midday on Thursday 17 December 2026, the same date in every time zone the tests may run in: the week asked for
    // is Monday 14 to Sunday 20.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 17, 12) });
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

  afterEach(() => {
    httpTesting.verify();
    vi.useRealTimers();
  });

  const thisWeek = '/api/sessions?from=2026-12-14&to=2026-12-20';

  // A little longer than a tick.
  const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

  // The next request the filter matches, once the work before it is done.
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
    const networkError = new ProgressEvent('error');
    const answer = (request: Awaited<ReturnType<typeof nextRequest>>, flush: () => void) =>
      unreachable ? request.error(networkError) : flush();
    const planRequest = await nextRequest('/api/plans/active');
    answer(planRequest, () =>
      activePlan ? planRequest.flush(activePlan) : planRequest.flush(null, { status: 204, statusText: 'No Content' }),
    );
    const routinesRequest = await nextRequest('/api/routines?archived=false');
    answer(routinesRequest, () => routinesRequest.flush(routines));
    const sessionsRequest = await nextRequest(thisWeek);
    answer(sessionsRequest, () => (weekFails ? sessionsRequest.error(networkError) : sessionsRequest.flush(sessions)));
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
    (await nextRequest(thisWeek)).flush([]);
    // The session in progress is asked for again too: there is no copy on the device to fall back on.
    (await nextRequest('/api/sessions/in-progress')).flush(null, { status: 204, statusText: 'No Content' });
    await clicking;
    await settle();
    await fixture.whenStable();

    expect(element.textContent).not.toContain(english.home.loadFailed);
    expect(element.textContent).toContain('Pull day');
  });

  // Moving between weeks

  type Rendered = Awaited<ReturnType<typeof render>>;
  const previousWeek = { ariaLabel: english.home.week.previous };
  const nextWeek = { ariaLabel: english.home.week.next };
  const backToThisWeek = { text: english.home.week.title };
  const weekOf = (from: string, to: string) => `/api/sessions?from=${from}&to=${to}`;
  const weekTitle = (element: HTMLElement) => element.querySelector('#home-week')?.textContent.trim();
  // English sets the range's dash between thin spaces (U+2009).
  const englishRange = (start: string, end: string) => `${start}\u2009–\u2009${end}`;

  // Presses a button of the card and answers the week it asks for (no sessions by default). Not awaited at first: the
  // harness waits for the page to be stable, which the request keeps it from until answered.
  async function moveWeek(
    { fixture, loader }: Rendered,
    button: Parameters<typeof RadButtonHarness.with>[0],
    week: string,
    answer: (request: Awaited<ReturnType<typeof nextRequest>>) => void = (request) => request.flush([]),
  ) {
    const clicking = (await loader.getHarness(RadButtonHarness.with(button))).click();
    answer(await nextRequest(week));
    await clicking;
    await settle();
    await fixture.whenStable();
  }

  const finishedOn = (startedAt: Date): SessionSummaryResponse => ({
    id: '9e3f1a2b-0000-4000-8000-000000000002',
    version: 1,
    startedAt: startedAt.toISOString(),
    timeZone: deviceTimeZone,
    finishedAt: new Date(startedAt.getTime() + 3_600_000).toISOString(),
    routineName: 'Push day',
    planName: null,
    loggedSets: 3,
    weightLifted: 960,
  });

  it('opens on the current week, with next disabled and no way back to it', async () => {
    const { element, loader } = await render(null);

    expect(weekTitle(element)).toBe('This week');
    expect(await (await loader.getHarness(RadButtonHarness.with(nextWeek))).isDisabled()).toBe(true);
    expect(await (await loader.getHarness(RadButtonHarness.with(previousWeek))).isDisabled()).toBe(false);
    expect(await loader.getAllHarnesses(RadButtonHarness.with(backToThisWeek))).toEqual([]);
  });

  it('moves back to an earlier week with its sessions, forward again, and back to this week', async () => {
    const page = await render(null);
    const { element, loader } = page;

    await moveWeek(page, previousWeek, weekOf('2026-12-07', '2026-12-13'));
    // Midday on Wednesday 2 December, on this device's clock.
    await moveWeek(page, previousWeek, weekOf('2026-11-30', '2026-12-06'), (request) =>
      request.flush([finishedOn(new Date(2026, 11, 2, 12))]),
    );

    expect(weekTitle(element)).toBe(englishRange('Nov 30', 'Dec 6'));
    const [wednesday, ...others] = markedDays(element);
    expect(others).toEqual([]);
    expect(wednesday.textContent).toContain('Wednesday, December 2');
    expect(wednesday.textContent).toContain('Push day');
    expect(wednesday.getAttribute('aria-current')).toBeNull();
    expect(await (await loader.getHarness(RadButtonHarness.with(nextWeek))).isDisabled()).toBe(false);

    await moveWeek(page, nextWeek, weekOf('2026-12-07', '2026-12-13'));
    expect(weekTitle(element)).toBe(englishRange('Dec 7', '13'));
    expect(markedDays(element)).toEqual([]);

    // The current week is read again: nothing is kept from the first visit.
    await moveWeek(page, backToThisWeek, thisWeek);
    expect(weekTitle(element)).toBe('This week');
    expect(await (await loader.getHarness(RadButtonHarness.with(nextWeek))).isDisabled()).toBe(true);
    expect(await loader.getAllHarnesses(RadButtonHarness.with(backToThisWeek))).toEqual([]);
  });

  it("shows a week whose sessions can't be loaded without them, and no error", async () => {
    const page = await render(null);

    await moveWeek(page, previousWeek, weekOf('2026-12-07', '2026-12-13'), (request) =>
      request.error(new ProgressEvent('error')),
    );

    expect(weekTitle(page.element)).toBe(englishRange('Dec 7', '13'));
    expect(page.element.querySelectorAll('app-week-card li')).toHaveLength(7);
    expect(markedDays(page.element)).toEqual([]);
    expect(page.element.querySelector('[role="alert"]')).toBeNull();
    expect(page.element.textContent).toContain('No active plan');
  });

  it('shows a week at once while it loads, and never the answer for a week already left', async () => {
    const { fixture, element } = await render(null, { sessions: [finishedOn(new Date(2026, 11, 16, 12))] });
    expect(markedDays(element)).toHaveLength(1);
    // The native button: a harness waits for the page to be stable first, which a week still loading keeps it from.
    const pressPrevious = () => {
      element.querySelector<HTMLButtonElement>(`button[aria-label="${english.home.week.previous}"]`)?.click();
      fixture.detectChanges();
    };
    const section = () => element.querySelector('app-week-card section');

    pressPrevious();
    const lastWeek = await nextRequest(weekOf('2026-12-07', '2026-12-13'));
    fixture.detectChanges();

    expect(weekTitle(element)).toBe(englishRange('Dec 7', '13'));
    expect(section()?.getAttribute('aria-busy')).toBe('true');
    expect(markedDays(element)).toEqual([]);

    // Previous again before that week answers: its request is dropped, and only the newer week's answer shows.
    pressPrevious();
    const weekBefore = await nextRequest(weekOf('2026-11-30', '2026-12-06'));
    expect(lastWeek.cancelled).toBe(true);
    weekBefore.flush([finishedOn(new Date(2026, 11, 2, 12))]);
    await settle();
    await fixture.whenStable();

    expect(weekTitle(element)).toBe(englishRange('Nov 30', 'Dec 6'));
    expect(section()?.getAttribute('aria-busy')).toBeNull();
    expect(markedDays(element).map((day) => day.textContent)).toEqual([expect.stringContaining('December 2')]);
  });

  it('follows the date into a new week when the page is shown again', async () => {
    const { fixture, element } = await render(null);

    vi.setSystemTime(new Date(2026, 11, 21, 12));
    document.dispatchEvent(new Event('visibilitychange'));
    (await nextRequest(weekOf('2026-12-21', '2026-12-27'))).flush([]);
    await settle();
    await fixture.whenStable();

    expect(weekTitle(element)).toBe('This week');
    expect(element.querySelector('app-week-card [aria-current="date"]')?.textContent).toContain('December 21');
  });
});
