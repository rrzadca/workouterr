import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import { type HttpRequest } from '@angular/common/http';
import { Location } from '@angular/common';
import type {
  ActivePlanResponse,
  ActivitySummaryResponse,
  RoutineResponse,
  SessionRequest,
  SessionResponse,
  SessionStartResponse,
  SessionSummaryResponse,
  YearSummaryResponse,
} from '@workouterr/api-client';
import english from '../../../../public/i18n/en.json';
import polish from '../../../../public/i18n/pl.json';
import { AuthService } from '../../core/auth/auth';
import { appIcons } from '../../core/icons';
import { legs, markedLegs, oldPlank, rideDetails, squat, summaryOf } from '../history/past-session.testing';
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
          langs: { en: english, pl: polish },
          translocoConfig: { availableLangs: ['en', 'pl'], defaultLang: 'en', reRenderOnLangChange: true },
          preloadLangs: true,
        }),
      ],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), provideRadIcons(appIcons)],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    // The device's copy of the account's language.
    localStorage.clear();
    vi.useRealTimers();
  });

  const weekOf = (from: string, to: string) => `?from=${from}&to=${to}`;
  const thisWeek = weekOf('2026-12-14', '2026-12-20');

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

  type SentRequest = Awaited<ReturnType<typeof nextRequest>>;

  // What a week answers: its lists (empty by default), or that one of them can't be had.
  interface WeekAnswer {
    sessions?: SessionSummaryResponse[] | 'fails';
    activities?: ActivitySummaryResponse[] | 'fails';
  }

  const networkError = new ProgressEvent('error');
  const answerList = (request: SentRequest, list: object[] | 'fails') => {
    if (list === 'fails') {
      request.error(networkError);
    } else {
      request.flush(list);
    }
  };

  async function answerWeek(week: string, { sessions = [], activities = [] }: WeekAnswer = {}) {
    answerList(await nextRequest(`/api/sessions${week}`), sessions);
    answerList(await nextRequest(`/api/activities${week}`), activities);
  }

  const emptyYear: YearSummaryResponse = {
    rides: { kilometers: 0, elevationGainMeters: 0 },
    hikes: { kilometers: 0, elevationGainMeters: 0 },
    walks: { kilometers: 0, movingTimeMinutes: 0 },
    weightTrainings: 0,
  };
  const yearRequest = (today = '2026-12-17', year?: number) =>
    nextRequest(`/api/progress/year-summary?today=${today}${year === undefined ? '' : `&year=${year}`}`);

  const isSave = (request: HttpRequest<unknown>) => request.method === 'PUT';

  // The page as a logged-in user opens it: the active plan (none by default), the active routines, the week's
  // finished sessions and activities (none by default; `fails`: that list can't be had) and the session in progress,
  // with its start data. `unreachable`: nothing can be had. `year`: what the year card gets, `open` for no answer yet.
  async function render(
    inProgress: unknown,
    {
      routines = [pushDay],
      activePlan = null,
      sessions,
      activities,
      unreachable = false,
      year = emptyYear,
      week = thisWeek,
      today = '2026-12-17',
      language = 'en',
    }: {
      routines?: RoutineResponse[];
      activePlan?: ActivePlanResponse | null;
      unreachable?: boolean;
      year?: YearSummaryResponse | 'fails' | 'open';
      week?: string;
      today?: string;
      language?: 'en' | 'pl';
    } & WeekAnswer = {},
  ) {
    const loggingIn = TestBed.inject(AuthService).loadCurrentUser();
    httpTesting.expectOne('/api/auth/me').flush({ id: userId, email: 'me@example.com' });
    await loggingIn;
    const fixture = TestBed.createComponent(Home);
    fixture.detectChanges();
    // Logged in, the account's settings load too (the rest timer reads them).
    httpTesting.expectOne('/api/settings').flush({ displayName: null, theme: null, restTimerSound: true, language });
    const answer = (request: SentRequest, flush: () => void) => (unreachable ? request.error(networkError) : flush());
    const planRequest = await nextRequest('/api/plans/active');
    answer(planRequest, () =>
      activePlan ? planRequest.flush(activePlan) : planRequest.flush(null, { status: 204, statusText: 'No Content' }),
    );
    const routinesRequest = await nextRequest('/api/routines?archived=false');
    answer(routinesRequest, () => routinesRequest.flush(routines));
    await answerWeek(week, unreachable ? { sessions: 'fails', activities: 'fails' } : { sessions, activities });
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
    // The year card is there, and asks, only once the page has loaded.
    if (!unreachable && year !== 'open') {
      const request = await yearRequest(today);
      if (year === 'fails') {
        request.error(networkError);
      } else {
        request.flush(year);
      }
    }
    await settle();
    // Never stable with a request open.
    if (year === 'open') {
      fixture.detectChanges();
    } else {
      await fixture.whenStable();
    }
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
    expect([...today.querySelectorAll('[data-part="text"]')].map((line) => line.textContent)).toEqual([
      'Push day',
      '1 h 12 min',
    ]);
  });

  it("shows the week without sessions when they can't be loaded, and the rest of the page", async () => {
    const { element } = await render(null, { sessions: 'fails' });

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
    await answerWeek(thisWeek);
    // The session in progress is asked for again too: there is no copy on the device to fall back on.
    (await nextRequest('/api/sessions/in-progress')).flush(null, { status: 204, statusText: 'No Content' });
    (await yearRequest()).flush(emptyYear);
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
  const weekTitle = (element: HTMLElement) => element.querySelector('#home-week')?.textContent.trim();
  // English sets the range's dash between thin spaces (U+2009).
  const englishRange = (start: string, end: string) => `${start}\u2009–\u2009${end}`;

  // Presses a button of the card and answers the week it asks for (nothing done in it by default). Not awaited at
  // first: the harness waits for the page to be stable, which the requests keep it from until answered.
  async function moveWeek(
    { fixture, loader }: Rendered,
    button: Parameters<typeof RadButtonHarness.with>[0],
    week: string,
    answer: WeekAnswer = {},
  ) {
    const clicking = (await loader.getHarness(RadButtonHarness.with(button))).click();
    await answerWeek(week, answer);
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
    await moveWeek(page, previousWeek, weekOf('2026-11-30', '2026-12-06'), {
      sessions: [finishedOn(new Date(2026, 11, 2, 12))],
    });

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

  it("shows a week that can't be loaded without entries, and no error", async () => {
    const page = await render(null);

    await moveWeek(page, previousWeek, weekOf('2026-12-07', '2026-12-13'), { sessions: 'fails', activities: 'fails' });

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
    const lastWeek = await nextRequest(`/api/sessions${weekOf('2026-12-07', '2026-12-13')}`);
    const lastWeeksActivities = await nextRequest(`/api/activities${weekOf('2026-12-07', '2026-12-13')}`);
    fixture.detectChanges();

    expect(weekTitle(element)).toBe(englishRange('Dec 7', '13'));
    expect(section()?.getAttribute('aria-busy')).toBe('true');
    expect(markedDays(element)).toEqual([]);

    // Previous again before that week answers: its requests are dropped, and only the newer week's answer shows.
    pressPrevious();
    const weekBefore = await nextRequest(`/api/sessions${weekOf('2026-11-30', '2026-12-06')}`);
    const weekBeforesActivities = await nextRequest(`/api/activities${weekOf('2026-11-30', '2026-12-06')}`);
    expect(lastWeek.cancelled).toBe(true);
    expect(lastWeeksActivities.cancelled).toBe(true);
    weekBefore.flush([finishedOn(new Date(2026, 11, 2, 12))]);
    await settle();
    fixture.detectChanges();
    // Only one of the two has answered: still loading, and nothing shows yet.
    expect(section()?.getAttribute('aria-busy')).toBe('true');
    expect(markedDays(element)).toEqual([]);
    weekBeforesActivities.flush([]);
    await settle();
    await fixture.whenStable();

    expect(weekTitle(element)).toBe(englishRange('Nov 30', 'Dec 6'));
    expect(section()?.getAttribute('aria-busy')).toBeNull();
    expect(markedDays(element).map((day) => day.textContent)).toEqual([expect.stringContaining('December 2')]);
  });

  // Activities beside the sessions

  const ride: ActivitySummaryResponse = {
    id: '9e3f1a2b-0000-4000-8000-0000000000a1',
    name: 'Morning loop',
    sport: 'Jazda',
    sportType: 'Ride',
    // Before the midday session of the same day in any time zone the tests may run in.
    startedAt: new Date(2026, 11, 16, 7).toISOString(),
    localDate: '2026-12-16',
    distanceMeters: 34709,
    movingTimeSeconds: 5548,
  };
  const strengthTraining: ActivitySummaryResponse = {
    ...ride,
    id: '9e3f1a2b-0000-4000-8000-0000000000a2',
    name: 'Evening gym',
    sport: 'Trening siłowy',
    sportType: 'WeightTraining',
    startedAt: new Date(2026, 11, 18, 19).toISOString(),
    localDate: '2026-12-18',
    distanceMeters: 0,
    movingTimeSeconds: 2245,
  };
  const texts = (container: Element | undefined) =>
    [...(container?.querySelectorAll('[data-part="text"]') ?? [])].map((line) => line.textContent.trim());
  // An entry's icon: its name for screen readers, and its drawing.
  const icon = (entry: Element) => {
    const drawn = entry.querySelector('rad-icon');
    return {
      label: drawn?.getAttribute('role') === 'img' ? drawn.getAttribute('aria-label') : null,
      paths: [...(drawn?.querySelectorAll('path') ?? [])].map((path) => path.getAttribute('d')),
    };
  };
  const gymSessionIcon = { label: 'Gym session', paths: [...appIcons.dumbbell.paths] };
  // The card's two lists: the week's days, and the entries under them (a phone's).
  const dayColumn = (element: HTMLElement, date: string) =>
    [...element.querySelectorAll('app-week-card ul:first-of-type > li')].find((day) => day.textContent.includes(date));
  const dayEntries = (element: HTMLElement, date: string) => [
    ...(dayColumn(element, date)?.querySelectorAll(':scope > button') ?? []),
  ];
  const entryRows = (element: HTMLElement) => [...element.querySelectorAll('app-week-card ul:nth-of-type(2) > li')];

  it("shows a week's activities on their days beside the sessions, in start order", async () => {
    const { element } = await render(null, {
      sessions: [finishedOn(new Date(2026, 11, 16, 12))],
      activities: [ride, strengthTraining],
    });

    const rideIcon = { label: 'Ride', paths: [...appIcons.bike.paths] };
    const wednesday = dayEntries(element, 'December 16');
    expect(wednesday.map((entry) => texts(entry))).toEqual([
      ['Morning loop', '34.7 km'],
      ['Push day', '1 h 0 min'],
    ]);
    expect(wednesday.map(icon)).toEqual([rideIcon, gymSessionIcon]);
    // The same in the list a phone shows, each with its weekday.
    expect(entryRows(element).map((row) => [row.querySelector('span')?.textContent, ...texts(row)])).toEqual([
      ['Wed', 'Morning loop', '34.7 km'],
      ['Wed', 'Push day', '1 h 0 min'],
      ['Fri', 'Evening gym', '37 min'],
    ]);
    expect(entryRows(element).map(icon)).toEqual([
      rideIcon,
      gymSessionIcon,
      { label: 'Weight Training', paths: [...appIcons.dumbbell.paths] },
    ]);
  });

  // Task 120, AC-1
  it('has a button for every entry, under the day and in the list, and no link to the history', async () => {
    const { element } = await render(null, { sessions: [finishedOn(new Date(2026, 11, 16, 12))], activities: [ride] });

    // What a screen reader reads: the icon's name, then the texts.
    const names = (container: Element | undefined) =>
      [...(container?.querySelectorAll('button') ?? [])].map((button) =>
        [icon(button).label, ...texts(button)].join(' '),
      );
    const expected = ['Ride Morning loop 34.7 km', 'Gym session Push day 1 h 0 min'];
    expect(names(dayColumn(element, 'December 16'))).toEqual(expected);
    expect(entryRows(element).flatMap((row) => names(row))).toEqual(expected);
    expect(element.querySelector('app-week-card a')).toBeNull();
  });

  it("shows an activity's moving time when it has no distance, and only its name when it has neither", async () => {
    const { element } = await render(null, {
      activities: [
        strengthTraining,
        { ...strengthTraining, id: '9e3f1a2b-0000-4000-8000-0000000000a3', name: 'Yoga', distanceMeters: null },
        {
          ...strengthTraining,
          id: '9e3f1a2b-0000-4000-8000-0000000000a4',
          name: 'Stretching',
          distanceMeters: null,
          movingTimeSeconds: null,
        },
      ],
    });

    // The name alone leaves no empty line.
    const expected = [['Evening gym', '37 min'], ['Yoga', '37 min'], ['Stretching']];
    expect(dayEntries(element, 'December 18').map((entry) => texts(entry))).toEqual(expected);
    expect(entryRows(element).map((row) => texts(row))).toEqual(expected);
  });

  it("names every entry's icon in the app's language, an unknown sport's as stored", async () => {
    const { element } = await render(null, {
      language: 'pl',
      sessions: [finishedOn(new Date(2026, 11, 16, 12))],
      activities: [
        { ...ride, sport: 'Ride' },
        { ...strengthTraining, sport: 'Motorcycling', sportType: null },
      ],
    });

    const names = ['Jazda', 'Trening na siłowni', 'Motorcycling'];
    const underDays = [...dayEntries(element, '16 grudnia'), ...dayEntries(element, '18 grudnia')];
    expect(underDays.map((entry) => icon(entry).label)).toEqual(names);
    expect(entryRows(element).map((row) => icon(row).label)).toEqual(names);
  });

  // How a day is marked: its circle's background and what is in it (a tick or the day's number), today's outline, and
  // what a screen reader hears.
  const dayMark = (element: HTMLElement, date: string) => {
    const column = dayColumn(element, date);
    const circle = column?.querySelector('.rounded-pill');
    return {
      background: [...(circle?.classList ?? [])].filter((name) => name.startsWith('bg-')).join(' '),
      content: circle?.querySelector('rad-icon') ? 'tick' : circle?.textContent.trim(),
      isOutlined: circle?.classList.contains('outline-2'),
      spoken: column?.querySelector('.sr-only')?.textContent.trim(),
    };
  };
  const sessionMark = { background: 'bg-accent', content: 'tick', isOutlined: false };
  const activityMark = { background: 'bg-accent-soft', content: 'tick', isOutlined: false };

  it('marks a day with a session, and the same with an activity beside it', async () => {
    const { element } = await render(null, {
      sessions: [finishedOn(new Date(2026, 11, 15, 12)), finishedOn(new Date(2026, 11, 16, 12))],
      activities: [ride],
    });

    expect(dayMark(element, 'December 15')).toEqual({
      ...sessionMark,
      spoken: 'Tuesday, December 15: session finished',
    });
    expect(dayMark(element, 'December 16')).toEqual({
      ...sessionMark,
      spoken: 'Wednesday, December 16: session finished',
    });
  });

  it('marks a day with only activities in its own way, of any sport, and leaves an empty day its number', async () => {
    const { element } = await render(null, { activities: [ride, strengthTraining] });

    expect(dayMark(element, 'December 16')).toEqual({
      ...activityMark,
      spoken: 'Wednesday, December 16: activity recorded',
    });
    expect(dayMark(element, 'December 18')).toEqual({
      ...activityMark,
      spoken: 'Friday, December 18: activity recorded',
    });
    expect(dayMark(element, 'December 15')).toEqual({
      background: 'bg-surface-sunken',
      content: '15',
      isOutlined: false,
      spoken: 'Tuesday, December 15',
    });
  });

  it("keeps today's outline on a day with only an activity", async () => {
    const { element } = await render(null, { activities: [{ ...ride, localDate: '2026-12-17' }] });

    expect(dayMark(element, 'December 17')).toEqual({
      ...activityMark,
      isOutlined: true,
      spoken: 'Thursday, December 17: activity recorded',
    });
  });

  it("says what a day's mark means in the app's language", async () => {
    const { element } = await render(null, {
      language: 'pl',
      sessions: [finishedOn(new Date(2026, 11, 16, 12))],
      activities: [strengthTraining],
    });

    expect(dayMark(element, '16 grudnia').spoken).toBe('środa, 16 grudnia: trening ukończony');
    expect(dayMark(element, '18 grudnia').spoken).toBe('piątek, 18 grudnia: aktywność zapisana');
  });

  it("shows the sessions when the activities can't be loaded, and the activities when the sessions can't", async () => {
    const page = await render(null, {
      sessions: [finishedOn(new Date(2026, 11, 16, 12))],
      activities: 'fails',
    });
    const { element } = page;
    expect(dayMark(element, 'December 16')).toMatchObject(sessionMark);
    expect(entryRows(element)).toHaveLength(1);
    expect(element.querySelector('[role="alert"]')).toBeNull();

    await moveWeek(page, previousWeek, weekOf('2026-12-07', '2026-12-13'), {
      sessions: 'fails',
      activities: [{ ...ride, localDate: '2026-12-09' }],
    });
    expect(dayMark(element, 'December 9')).toMatchObject(activityMark);
    expect(texts(dayColumn(element, 'December 9'))).toContain('Morning loop');
    expect(element.querySelector('[role="alert"]')).toBeNull();
  });

  it('follows the date into a new week when the page is shown again', async () => {
    const { fixture, element } = await render(null);

    vi.setSystemTime(new Date(2026, 11, 21, 12));
    document.dispatchEvent(new Event('visibilitychange'));
    await answerWeek(weekOf('2026-12-21', '2026-12-27'));
    (await yearRequest('2026-12-21')).flush(emptyYear);
    await settle();
    await fixture.whenStable();

    expect(weekTitle(element)).toBe('This week');
    expect(element.querySelector('app-week-card [aria-current="date"]')?.textContent).toContain('December 21');
  });

  // The year card (task 99)

  const yearCard = (element: HTMLElement) => element.querySelector('app-year-card')!;
  const someYear: YearSummaryResponse = { ...emptyYear, weightTrainings: 143 };

  // AC-12
  it.each([
    ['the session in progress', () => inProgress(), pushPull, 'Session in progress'],
    ['the suggested routine', () => null, pushPull, 'Next in plan'],
    ['the hint to set a plan', () => null, null, 'No active plan'],
  ])('has the year last, under %s', async (_, session, activePlan, above) => {
    const { element } = await render(session(), { routines: [pushDay, pullDay], activePlan, year: someYear });

    const card = yearCard(element);
    expect(card.textContent).toContain('This year');
    expect(card.textContent).toContain('143');
    expect(card.nextElementSibling).toBeNull();
    expect(card.previousElementSibling?.textContent).toContain(above);
  });

  // AC-12
  it('keeps the message of a failed start beside its button, above the year', async () => {
    const { fixture, element, loader } = await render(null, { routines: [pushDay, pullDay], activePlan: pushPull });

    await (await loader.getHarness(RadButtonHarness.with({ text: 'Start session' }))).click();
    (await nextRequest('/api/plans/active')).error(networkError);
    await settle();
    await fixture.whenStable();

    const card = yearCard(element);
    expect(card.nextElementSibling).toBeNull();
    expect(card.previousElementSibling?.getAttribute('role')).toBe('alert');
  });

  // AC-13
  it("doesn't wait for the year", async () => {
    const { fixture, element } = await render(null, {
      routines: [pushDay, pullDay],
      activePlan: pushPull,
      year: 'open',
    });

    expect(element.querySelectorAll('app-week-card li')).toHaveLength(7);
    expect(element.textContent).toContain('Start session');
    const busy = () => yearCard(element).querySelector('section')?.getAttribute('aria-busy');
    expect(yearCard(element).textContent).toContain('This year');
    expect(busy()).toBe('true');

    (await yearRequest()).flush(someYear);
    await settle();
    await fixture.whenStable();
    expect(busy()).toBeNull();
    expect(yearCard(element).textContent).toContain('143');
  });

  // AC-14
  it("says so in its card alone when the year can't be loaded, and asks again only for it", async () => {
    const { fixture, element, loader } = await render(null, {
      routines: [pushDay, pullDay],
      activePlan: pushPull,
      year: 'fails',
    });

    expect(element.querySelectorAll('[role="alert"]')).toHaveLength(1);
    expect(yearCard(element).querySelector('[role="alert"]')?.textContent).toContain(english.home.year.loadFailed);
    expect(element.querySelectorAll('app-week-card li')).toHaveLength(7);

    const clicking = (await loader.getHarness(RadButtonHarness.with({ text: english.home.tryAgain }))).click();
    (await yearRequest()).flush(someYear);
    // Any other request would fail `verify`.
    await clicking;
    await settle();
    await fixture.whenStable();
    expect(element.querySelector('[role="alert"]')).toBeNull();
    expect(yearCard(element).textContent).toContain('143');
  });

  // AC-14
  it("starts a session when the year can't be loaded", async () => {
    const { loader } = await render(null, { routines: [pushDay, pullDay], activePlan: pushPull, year: 'fails' });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    await startWith(loader, 'Start session', pullDay, pushPull);

    expect(navigate).toHaveBeenCalledWith(['/session']);
  });

  // AC-15
  it('follows the date into a new year when the page is shown again, without the old numbers', async () => {
    vi.setSystemTime(new Date(2026, 11, 31, 12));
    const { fixture, element } = await render(null, {
      week: weekOf('2026-12-28', '2027-01-03'),
      today: '2026-12-31',
      year: someYear,
    });
    expect(yearCard(element).textContent).toContain('143');

    // Friday, in the same week: only the year is asked for.
    vi.setSystemTime(new Date(2027, 0, 1, 12));
    document.dispatchEvent(new Event('visibilitychange'));
    const newYear = await yearRequest('2027-01-01');
    fixture.detectChanges();
    expect(yearCard(element).textContent).not.toContain('143');

    newYear.flush({ ...emptyYear, weightTrainings: 1 });
    await settle();
    await fixture.whenStable();
    expect(yearCard(element).querySelector('dl')?.textContent).toMatch(/Weight training\s*1\s*$/);
  });

  // Moving between years (task 110)

  const previousYear = { ariaLabel: english.home.year.previous };
  const nextYear = { ariaLabel: english.home.year.next };
  const yearTitle = (element: HTMLElement) => element.querySelector('#home-year')?.textContent.trim();

  // As `moveWeek`, for the year card. Any other request would fail `verify`.
  async function moveYear(
    { fixture, loader }: Rendered,
    button: Parameters<typeof RadButtonHarness.with>[0],
    today: string,
    year?: number,
  ) {
    const clicking = (await loader.getHarness(RadButtonHarness.with(button))).click();
    (await yearRequest(today, year)).flush(someYear);
    await clicking;
    await settle();
    await fixture.whenStable();
  }

  // Task 110, AC-12
  it('stays on an earlier year when the date changes, with next leading through the year just ended', async () => {
    vi.setSystemTime(new Date(2026, 11, 31, 12));
    const page = await render(null, { week: weekOf('2026-12-28', '2027-01-03'), today: '2026-12-31' });
    const { fixture, element } = page;
    await moveYear(page, previousYear, '2026-12-31', 2025);

    vi.setSystemTime(new Date(2027, 0, 1, 12));
    document.dispatchEvent(new Event('visibilitychange'));
    // The same year, asked for again with the new date.
    (await yearRequest('2027-01-01', 2025)).flush(someYear);
    await settle();
    await fixture.whenStable();
    expect(yearTitle(element)).toBe('2025');

    await moveYear(page, nextYear, '2027-01-01', 2026);
    expect(yearTitle(element)).toBe('2026');
    await moveYear(page, nextYear, '2027-01-01');
    expect(yearTitle(element)).toBe('This year');
  });

  // Task 110, AC-14 and AC-13: found by their names, so the week's and the year's buttons are told apart.
  it('moves the week and the year each on its own', async () => {
    const page = await render(null);
    const { element } = page;

    await moveYear(page, previousYear, '2026-12-17', 2025);
    expect(yearTitle(element)).toBe('2025');
    expect(weekTitle(element)).toBe('This week');

    await moveWeek(page, previousWeek, weekOf('2026-12-07', '2026-12-13'));
    expect(yearTitle(element)).toBe('2025');
    expect(weekTitle(element)).toBe(englishRange('Dec 7', '13'));
  });

  // An entry's details in a dialog (task 120)
  describe("with an entry's details open", () => {
    const loop: ActivitySummaryResponse = { ...ride, id: rideDetails.id };
    const pullPush: ActivePlanResponse = {
      ...pushPull,
      rotation: { ...pushPull.rotation, nextEntryId: pushPull.plan.entries[0].id },
    };
    const dialogs = () => document.querySelectorAll('rad-dialog-container');
    const details = () => document.querySelector('app-entry-details-dialog');
    const pressIn = (container: Element | null, text: string) =>
      [...container!.querySelectorAll('button')].find((button) => button.textContent?.trim() === text)!.click();
    const names = (element: HTMLElement) => entryRows(element).map((row) => texts(row)[0]);
    const suggested = (element: HTMLElement) =>
      element.querySelector('section[aria-label="Next in plan · Push / Pull"] h2')?.textContent?.trim();

    afterEach(() => vi.restoreAllMocks());

    // The page with a session and a ride on Wednesday, a plan suggesting Pull day, and a year of 143 trainings.
    const renderWeek = () =>
      render(null, {
        routines: [pushDay, pullDay],
        activePlan: pushPull,
        sessions: [summaryOf(legs)],
        activities: [loop],
        year: someYear,
      });

    // Taps the entry under its day, as on an iPad, and answers what its dialog asks for.
    async function openEntry({ fixture, element }: Rendered, name: 'Legs' | 'Morning loop', session = legs) {
      [...element.querySelectorAll<HTMLElement>('app-week-card ul:first-of-type button')]
        .find((button) => button.textContent?.includes(name))!
        .click();
      if (name === 'Legs') {
        (await nextRequest(`/api/sessions/${legs.id}`)).flush(session);
        (await nextRequest('/api/exercises?archived=false')).flush([squat]);
        (await nextRequest('/api/exercises?archived=true')).flush([oldPlank]);
      } else {
        (await nextRequest(`/api/activities/${rideDetails.id}`)).flush(rideDetails);
      }
      await settle();
      await fixture.whenStable();
    }

    // Saves the squat's mark as "Decrease"; the API answers with this session.
    async function saveEdit(saved: SessionResponse = markedLegs('DECREASE', 4)) {
      pressIn(details(), 'Edit');
      await settle();
      const editor = document.querySelector('app-session-editor-dialog')!;
      [...editor.querySelectorAll('rad-form-input-radio')]
        .find((radio) => radio.textContent?.includes('Decrease'))!
        .querySelector('input')!
        .click();
      await settle();
      pressIn(editor, 'Save');
      (await nextRequest(isSave)).flush(saved);
      await settle();
    }

    async function confirmDelete(kind: 'session' | 'activity' = 'session') {
      pressIn(details(), 'Delete');
      await settle();
      pressIn(document.querySelector(`app-delete-${kind}-dialog`), 'Delete');
      (await nextRequest((request) => request.method === 'DELETE')).flush(null, {
        status: 204,
        statusText: 'No Content',
      });
      await settle();
    }

    // What the page asks for after a change, still open; asking for any of it twice would fail `verify`.
    async function reloads(week = thisWeek, year?: number) {
      return {
        sessions: await nextRequest(`/api/sessions${week}`),
        activities: await nextRequest(`/api/activities${week}`),
        year: await yearRequest('2026-12-17', year),
        plan: await nextRequest('/api/plans/active'),
      };
    }

    async function done({ fixture }: Rendered) {
      await settle();
      await fixture.whenStable();
    }

    // Task 124, AC-12
    it.each([
      { name: 'Legs', hasRecording: true, size: 'md' },
      { name: 'Morning loop', hasRecording: true, size: 'lg' },
      { name: 'Morning loop', hasRecording: false, size: 'md' },
      { name: 'Morning loop', hasRecording: undefined, size: 'md' },
    ] as const)('opens $name (recorded: $hasRecording) in the size $size', async ({ name, hasRecording, size }) => {
      const page = await render(null, { sessions: [summaryOf(legs)], activities: [{ ...loop, hasRecording }] });
      await openEntry(page, name);

      expect(dialogs()[0].classList).toContain(`rad-dialog-container--${size}`);
    });

    // AC-6
    it('follows an edit under the dialog, without anything leaving the page meanwhile', async () => {
      const page = await renderWeek();
      const { element } = page;
      await openEntry(page, 'Legs');
      await saveEdit();
      expect(details()?.textContent).toContain('Decrease');

      const requests = await reloads();
      const expectAllThere = () => {
        expect(names(element)).toEqual(['Morning loop', 'Legs']);
        expect(dayMark(element, 'December 16')).toMatchObject(sessionMark);
        expect(yearCard(element).textContent).toContain('143');
        expect(yearCard(element).querySelector('rad-spinner')).toBeNull();
        expect(suggested(element)).toBe('Pull day');
      };
      expectAllThere();
      requests.sessions.flush([{ ...summaryOf(legs), finishedAt: '2026-12-16T12:30:00Z' }]);
      await settle();
      expectAllThere();
      requests.activities.flush([loop]);
      requests.year.flush({ ...someYear, weightTrainings: 144 });
      requests.plan.flush(pullPush);
      await done(page);

      expect(entryRows(element).map((row) => texts(row))).toEqual([
        ['Morning loop', '34.7 km'],
        ['Legs', '1 h 30 min'],
      ]);
      expect(yearCard(element).textContent).toContain('144');
      expect(suggested(element)).toBe('Push day');
      expect(details()).not.toBeNull();
    });

    // AC-7
    it('stays on an earlier week and an earlier year after an edit, and asks for those', async () => {
      const page = await renderWeek();
      const { element } = page;
      const lastWeek = weekOf('2026-12-07', '2026-12-13');
      const lastLegs = { ...legs, startedAt: '2026-12-09T11:00:00Z', finishedAt: '2026-12-09T12:12:00Z' };
      await moveWeek(page, previousWeek, lastWeek, { sessions: [summaryOf(lastLegs)] });
      await moveYear(page, previousYear, '2026-12-17', 2025);

      await openEntry(page, 'Legs', lastLegs);
      await saveEdit({ ...lastLegs, version: 4 });
      const requests = await reloads(lastWeek, 2025);
      requests.sessions.flush([summaryOf(lastLegs)]);
      requests.activities.flush([]);
      requests.year.flush(someYear);
      requests.plan.flush(pushPull);
      await done(page);

      expect(weekTitle(element)).toBe(englishRange('Dec 7', '13'));
      expect(yearTitle(element)).toBe('2025');
      expect(names(element)).toEqual(['Legs']);
    });

    // AC-8
    it('drops a session moved to another week, whose details stay open', async () => {
      const page = await renderWeek();
      await openEntry(page, 'Legs');
      const moved = { ...legs, version: 4, startedAt: '2026-12-09T11:00:00Z', finishedAt: '2026-12-09T12:12:00Z' };
      await saveEdit(moved);
      const requests = await reloads();
      requests.sessions.flush([]);
      requests.activities.flush([loop]);
      requests.year.flush(someYear);
      requests.plan.flush(pushPull);
      await done(page);

      expect(names(page.element)).toEqual(['Morning loop']);
      expect(details()?.textContent).toContain('Wednesday, December 9, 2026');
    });

    // AC-9, and AC-14 for a deleted entry
    it('drops a deleted session with its tick and its share of the year, and suggests anew', async () => {
      const page = await renderWeek();
      const { element } = page;
      await openEntry(page, 'Legs');
      await confirmDelete();
      expect(dialogs()).toHaveLength(0);
      expect(document.activeElement?.id).toBe('home-week');

      const requests = await reloads();
      requests.sessions.flush([]);
      requests.activities.flush([loop]);
      requests.year.flush({ ...someYear, weightTrainings: 142 });
      requests.plan.flush(pullPush);
      await done(page);

      expect(names(element)).toEqual(['Morning loop']);
      expect(dayMark(element, 'December 16')).toMatchObject(activityMark);
      expect(yearCard(element).textContent).toContain('142');
      expect(suggested(element)).toBe('Push day');
      expect(document.activeElement?.id).toBe('home-week');
    });

    // Task 131, AC-11
    it('drops a deleted activity from the week and its share from the year, on those shown', async () => {
      const page = await renderWeek();
      const { element } = page;
      await moveYear(page, previousYear, '2026-12-17', 2025);
      await openEntry(page, 'Morning loop');
      await confirmDelete('activity');
      expect(dialogs()).toHaveLength(0);

      const requests = await reloads(thisWeek, 2025);
      requests.sessions.flush([summaryOf(legs)]);
      requests.activities.flush([]);
      requests.year.flush({ ...someYear, weightTrainings: 142 });
      requests.plan.flush(pushPull);
      await done(page);

      expect(names(element)).toEqual(['Legs']);
      expect(yearTitle(element)).toBe('2025');
      expect(yearCard(element).textContent).toContain('142');
      expect(document.activeElement?.id).toBe('home-week');
    });

    // AC-11
    it.each(['sessions', 'year', 'plan'] as const)(
      "says what it says today when the %s can't be loaded after a change, under the open dialog",
      async (failed) => {
        const page = await renderWeek();
        const { element } = page;
        await openEntry(page, 'Legs');
        await saveEdit();
        const requests = await reloads();
        const answers = {
          sessions: [summaryOf(legs)],
          activities: [loop],
          year: someYear,
          plan: pushPull,
        };
        for (const name of ['sessions', 'activities', 'year', 'plan'] as const) {
          if (name === failed) {
            requests[name].error(networkError);
          } else {
            requests[name].flush(answers[name]);
          }
        }
        await done(page);

        const alerts = [...element.querySelectorAll('[role="alert"]')].map((alert) => alert.textContent?.trim());
        expect(alerts).toEqual(
          { sessions: [], year: [english.home.year.loadFailed], plan: [english.home.loadFailed] }[failed],
        );
        if (failed === 'sessions') {
          expect(names(element)).toEqual(['Morning loop']);
        }
        expect(details()?.textContent).toContain('Decrease');
      },
    );

    // AC-5
    it('asks for the week again once the details of an entry that is gone are closed', async () => {
      const page = await renderWeek();
      const { fixture, element } = page;
      element.querySelector<HTMLElement>('app-week-card ul:first-of-type button')!.click();
      (await nextRequest(`/api/activities/${rideDetails.id}`)).flush(null, { status: 404, statusText: 'Not Found' });
      await settle();
      await fixture.whenStable();
      expect(details()?.textContent).toContain(english.history.notFound);

      pressIn(details(), 'Close');
      await answerWeek(thisWeek, { sessions: [summaryOf(legs)] });
      await done(page);
      expect(names(element)).toEqual(['Legs']);
      expect(document.activeElement?.id).toBe('home-week');
    });

    // AC-12
    it.each([
      ['Close', () => pressIn(details(), 'Close')],
      ['Escape', () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27 }))],
      ['a tap outside', () => document.querySelector<HTMLElement>('.cdk-overlay-backdrop')!.click()],
    ])('closes on %s, with the address as it was throughout', async (_, close) => {
      const page = await renderWeek();
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl');
      const address = TestBed.inject(Location).path();
      await openEntry(page, 'Morning loop');
      expect(details()).not.toBeNull();
      expect(TestBed.inject(Location).path()).toBe(address);

      close();
      await done(page);
      expect(dialogs()).toHaveLength(0);
      expect(TestBed.inject(Location).path()).toBe(address);
      expect(navigate).not.toHaveBeenCalled();
    });

    // AC-13
    it('leaves no dialog behind when the page goes, not even an editor asking about its changes', async () => {
      const page = await renderWeek();
      await openEntry(page, 'Legs');
      pressIn(details(), 'Edit');
      await settle();
      const editor = document.querySelector('app-session-editor-dialog')!;
      [...editor.querySelectorAll<HTMLInputElement>('rad-form-input-radio input')].at(0)!.click();
      await settle();
      pressIn(editor, 'Cancel');
      await settle();
      expect(dialogs()).toHaveLength(3);

      page.fixture.destroy();
      await settle();
      expect(dialogs()).toHaveLength(0);
    });

    // AC-14: jsdom has no layout, so here every entry counts as shown.
    it('returns the focus to the tapped entry, and to the title when a late answer takes that entry away', async () => {
      vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockReturnValue(document.body);
      const page = await renderWeek();
      await openEntry(page, 'Legs');
      pressIn(details(), 'Close');
      await done(page);
      expect(document.activeElement?.textContent).toContain('Legs');

      await openEntry(page, 'Legs');
      await saveEdit();
      const requests = await reloads();
      pressIn(details(), 'Close');
      await settle();
      expect(document.activeElement?.textContent).toContain('Legs');
      requests.sessions.flush([]);
      requests.activities.flush([loop]);
      requests.year.flush(someYear);
      requests.plan.flush(pushPull);
      await done(page);
      expect(document.activeElement?.id).toBe('home-week');
    });
  });

  // The next training in a dialog (task 122); what it shows is `next-training-dialog.spec.ts`'s.
  describe('with the next training open', () => {
    const benchPress = { ...squat, id: pushDay.entries[0].exerciseId, name: 'Bench press' };
    const pullDayStart: SessionStartResponse = { ...pushDayStart, routineId: pullDay.id, routineName: pullDay.name };
    const serverError = { status: 500, statusText: 'Internal Server Error' };
    const dialogs = () => document.querySelectorAll('rad-dialog-container');
    const training = () => document.querySelector('app-next-training-dialog');
    const card = (element: HTMLElement) => element.querySelector('app-next-training-card');
    const alertIn = (container: Element | null) => container?.querySelector('[role="alert"]')?.textContent?.trim();
    const buttonIn = (container: Element | null, text: string) =>
      [...container!.querySelectorAll('button')].find((button) => button.textContent?.trim() === text)!;
    const startRequest = () => nextRequest(`/api/sessions/start/${pullDay.id}`);

    afterEach(() => vi.restoreAllMocks());

    const renderSuggestion = () => render(null, { routines: [pushDay, pullDay], activePlan: pushPull });

    async function done({ fixture }: Rendered) {
      await settle();
      await fixture.whenStable();
    }

    // Taps Details and answers what the dialog asks for.
    async function openTraining(page: Rendered) {
      buttonIn(card(page.element), 'Details').click();
      (await startRequest()).flush(pullDayStart);
      (await nextRequest('/api/exercises?archived=false')).flush([benchPress]);
      await done(page);
      expect(training()?.textContent).toContain('3 × 10 @ 40 kg');
    }

    // Taps the dialog's Start and answers up to the first save, which is still open.
    async function startFromDialog() {
      buttonIn(training(), 'Start session').click();
      (await nextRequest('/api/plans/active')).flush(pushPull);
      (await startRequest()).flush(pullDayStart);
      return nextRequest(isSave);
    }

    const savedAs = ({ startedAt, timeZone }: SessionRequest) => ({
      ...startSession(pullDayStart, startedAt, timeZone),
      version: 1,
    });

    // AC-7
    it('has Details off for a routine without exercises', async () => {
      const empty = await render(null, { routines: [pushDay, { ...pullDay, entries: [] }], activePlan: pushPull });
      expect(buttonIn(card(empty.element), 'Details').disabled).toBe(true);
    });

    // AC-7
    it('has Details off while a start is on its way', async () => {
      const page = await renderSuggestion();
      const details = buttonIn(card(page.element), 'Details');
      expect(details.disabled).toBe(false);

      buttonIn(card(page.element), 'Start session').click();
      const planRequest = await nextRequest('/api/plans/active');
      page.fixture.detectChanges();
      expect(details.disabled).toBe(true);

      planRequest.error(networkError);
      await done(page);
      expect(details.disabled).toBe(false);
    });

    // AC-2 and AC-8: any save would fail `verify`.
    it('asks for the targets at every opening, and saves nothing', async () => {
      const page = await renderSuggestion();
      await openTraining(page);
      expect(training()?.querySelector('h2')?.textContent?.trim()).toBe('Pull day');
      buttonIn(training(), 'Close').click();
      await done(page);

      await openTraining(page);
      expect(dialogs()).toHaveLength(1);
    });

    // AC-9
    it("starts the session for the plan's entry, and leaves no dialog over it", async () => {
      const page = await renderSuggestion();
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      await openTraining(page);

      const save = await startFromDialog();
      const body = save.request.body as SessionRequest;
      expect(body).toMatchObject({
        routineId: pullDay.id,
        planEntryId: pushPull.rotation.nextEntryId,
        exercises: [{ targetWeight: 40, targetReps: 10 }],
      });
      save.flush(savedAs(body));
      await done(page);

      expect(navigate).toHaveBeenCalledWith(['/session']);
      expect(dialogs()).toHaveLength(0);
    });

    // AC-10
    it('stays open with the reason when the start fails, and starts on a second try', async () => {
      const page = await renderSuggestion();
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      await openTraining(page);
      (await startFromDialog()).flush(null, serverError);
      await done(page);
      expect(alertIn(training())).toBe(english.sessionStart.serverError);
      expect(navigate).not.toHaveBeenCalled();

      const save = await startFromDialog();
      page.fixture.detectChanges();
      expect(alertIn(training())).toBeUndefined();
      save.flush(savedAs(save.request.body as SessionRequest));
      await done(page);
      expect(navigate).toHaveBeenCalledWith(['/session']);
      expect(dialogs()).toHaveLength(0);
    });

    // AC-10
    it("keeps the card's message to the card, and shows the dialog's under the card once closed", async () => {
      const page = await renderSuggestion();
      const underCard = () => alertIn(page.element);
      buttonIn(card(page.element), 'Start session').click();
      (await nextRequest('/api/plans/active')).error(networkError);
      await done(page);
      expect(underCard()).toBe(english.sessionStart.unreachable);

      await openTraining(page);
      expect(alertIn(training())).toBeUndefined();
      (await startFromDialog()).flush(null, serverError);
      await done(page);
      buttonIn(training(), 'Close').click();
      await done(page);
      expect(underCard()).toBe(english.sessionStart.serverError);
    });

    // AC-11
    it('gives way to a session started on another device, with the focus on going back to it', async () => {
      const page = await renderSuggestion();
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      await openTraining(page);
      (await startFromDialog()).flush(
        { status: 409, reason: 'ANOTHER_IN_PROGRESS', session: inProgress() },
        { status: 409, statusText: 'Conflict' },
      );
      (await nextRequest('/api/sessions/in-progress')).flush(inProgress());
      (await nextRequest(`/api/sessions/start/${pushDay.id}`)).flush(pushDayStart);
      await done(page);

      expect(dialogs()).toHaveLength(0);
      expect(navigate).not.toHaveBeenCalled();
      const session = page.element.querySelector('app-session-in-progress-card');
      expect(alertIn(session)).toBe(english.sessionStart.startedElsewhere);
      expect(document.activeElement).toBe(buttonIn(session, 'Back to session'));
    });

    // AC-12: in jsdom, as in Safari, a tap doesn't focus the button.
    it.each([
      ['Close', () => buttonIn(training(), 'Close').click()],
      ['Escape', () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27 }))],
      ['a tap outside', () => document.querySelector<HTMLElement>('.cdk-overlay-backdrop')!.click()],
    ])('closes on %s, with the focus on Details and the address as it was', async (_, close) => {
      const page = await renderSuggestion();
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl');
      const address = TestBed.inject(Location).path();
      await openTraining(page);
      expect(TestBed.inject(Location).path()).toBe(address);

      close();
      await done(page);
      expect(dialogs()).toHaveLength(0);
      expect(document.activeElement).toBe(buttonIn(card(page.element), 'Details'));
      expect(TestBed.inject(Location).path()).toBe(address);
      expect(navigate).not.toHaveBeenCalled();
    });

    // AC-12: Details is off until the start ends, and takes no focus until then.
    it('goes on with a start when closed during it, and gives Details the focus if it fails', async () => {
      const page = await renderSuggestion();
      await openTraining(page);
      const save = await startFromDialog();
      buttonIn(training(), 'Close').click();
      await settle();
      expect(dialogs()).toHaveLength(0);
      expect(buttonIn(card(page.element), 'Start session').getAttribute('aria-busy')).toBe('true');

      save.flush(null, serverError);
      await done(page);
      expect(alertIn(page.element)).toBe(english.sessionStart.serverError);
      expect(document.activeElement).toBe(buttonIn(card(page.element), 'Details'));
    });

    // AC-12
    it('leaves no dialog behind when the page goes', async () => {
      const page = await renderSuggestion();
      await openTraining(page);

      page.fixture.destroy();
      await settle();
      expect(dialogs()).toHaveLength(0);
    });
  });
});
