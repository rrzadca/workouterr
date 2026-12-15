import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
import { RadDialogHarness } from '@rrzadca/radinf-ui/dialog/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import type { ActivePlanResponse, RoutineResponse, SessionRequest, SessionStartResponse } from '@workouterr/api-client';
import english from '../../../../public/i18n/en.json';
import { AuthService } from '../../core/auth/auth';
import { appIcons } from '../../shared/icons';
import { startSession } from '../session/session-changes';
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

const pullDay: RoutineResponse = { ...pushDay, id: '7a1c2b3d-0000-4000-8000-000000000002', name: 'Pull day' };
const legDay: RoutineResponse = { ...pushDay, id: '7a1c2b3d-0000-4000-8000-000000000003', name: 'Leg day' };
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

  const settle = () => new Promise((resolve) => setTimeout(resolve));

  // The page as a logged-in user opens it: the active plan (none by default) loads with the rest.
  async function render(
    inProgress: unknown,
    {
      routines = [pushDay],
      activePlan = null,
    }: { routines?: RoutineResponse[]; activePlan?: ActivePlanResponse | null } = {},
  ) {
    const loggingIn = TestBed.inject(AuthService).loadCurrentUser();
    httpTesting
      .expectOne('/api/auth/me')
      .flush({ id: '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e01', email: 'me@example.com' });
    await loggingIn;
    const fixture = TestBed.createComponent(Home);
    fixture.detectChanges();
    // Logged in, the account's settings load too (the rest timer reads them).
    httpTesting
      .expectOne('/api/settings')
      .flush({ displayName: null, theme: null, restTimerSound: true, language: 'en' });
    httpTesting.expectOne('/api/routines?archived=false').flush(routines);
    const activePlanRequest = httpTesting.expectOne('/api/plans/active');
    if (activePlan) {
      activePlanRequest.flush(activePlan);
    } else {
      activePlanRequest.flush(null, { status: 204, statusText: 'No Content' });
    }
    const inProgressRequest = httpTesting.expectOne('/api/sessions/in-progress');
    if (inProgress) {
      inProgressRequest.flush(inProgress);
      await settle();
      httpTesting.expectOne(`/api/sessions/start/${pushDay.id}`).flush(pushDayStart);
      await settle();
    } else {
      inProgressRequest.flush(null, { status: 204, statusText: 'No Content' });
    }
    await fixture.whenStable();
    return {
      fixture,
      element: fixture.nativeElement as HTMLElement,
      loader: TestbedHarnessEnvironment.loader(fixture),
      documentLoader: TestbedHarnessEnvironment.documentRootLoader(fixture),
    };
  }

  it('starts a routine: saves the new session, then opens it', async () => {
    const { fixture, loader } = await render(null);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    await (await loader.getHarness(RadButtonHarness.with({ text: 'Start' }))).click();
    httpTesting.expectOne(`/api/sessions/start/${pushDay.id}`).flush(pushDayStart);
    await settle();
    const save = httpTesting.expectOne((request) => request.method === 'PUT');
    const body = save.request.body as SessionRequest;
    expect(body).toMatchObject({ version: 0, routineId: pushDay.id });
    save.flush({ ...startSession(pushDayStart, body.startedAt, body.timeZone), version: 1 });
    await settle();
    await fixture.whenStable();

    expect(navigate).toHaveBeenCalledWith(['/session']);
  });

  // Starts with the given button and answers the session's first save; the request it sent.
  async function startWith(
    loader: ReturnType<typeof TestbedHarnessEnvironment.loader>,
    text: string,
    routine: RoutineResponse,
  ) {
    await (await loader.getHarness(RadButtonHarness.with({ text }))).click();
    httpTesting.expectOne(`/api/sessions/start/${routine.id}`).flush({ ...pushDayStart, routineId: routine.id });
    await settle();
    const save = httpTesting.expectOne((request) => request.method === 'PUT');
    const body = save.request.body as SessionRequest;
    save.flush({ ...startSession(pushDayStart, body.startedAt, body.timeZone), version: 1 });
    await settle();
    return body;
  }

  it("suggests the active plan's next routine, and starts it for its plan entry", async () => {
    const { element, loader } = await render(null, { routines: [pushDay, pullDay], activePlan: pushPull });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    const suggestion = element.querySelector('section[aria-label="Next in plan · Push / Pull"]');
    expect(suggestion?.querySelector('h2')?.textContent).toContain('Pull day');
    expect(suggestion?.querySelector('[aria-current="step"]')?.textContent).toContain('Pull day');
    expect(element.textContent).toContain('Another routine');

    const body = await startWith(loader, 'Start session', pullDay);
    expect(body).toMatchObject({ routineId: pullDay.id, planEntryId: pushPull.rotation.nextEntryId });
  });

  it('starts a routine of the plan from the list for the entry the rotation gives it, and marks the others', async () => {
    const { element, loader } = await render(null, { routines: [pushDay, legDay], activePlan: pushPull });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    const legRow = [...element.querySelectorAll('li')].find((row) => row.textContent?.includes('Leg day'));
    expect(legRow?.textContent).toContain('Out of plan');

    const body = await startWith(loader, 'Start', pushDay);
    expect(body).toMatchObject({ routineId: pushDay.id, planEntryId: pushPull.plan.entries[0].id });
  });

  it('without an active plan, offers to set one, and starts routines outside any plan', async () => {
    const { element, loader } = await render(null);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    expect(element.textContent).toContain('No active plan');
    expect(await loader.getHarness(RadButtonHarness.with({ text: 'Set a plan' }))).toBeTruthy();
    expect(element.textContent).not.toContain('Out of plan');

    const body = await startWith(loader, 'Start', pushDay);
    expect(body.planEntryId).toBeNull();
  });

  const inProgress = () => ({
    ...startSession(pushDayStart, new Date().toISOString(), 'Europe/Warsaw'),
    version: 2,
  });

  it('shows the session in progress to go back to, above the routines', async () => {
    const { element, loader } = await render(inProgress());

    expect(element.textContent).toContain('Session in progress');
    expect(element.textContent).toContain('0 of 3 sets logged');
    expect(await loader.getHarness(RadButtonHarness.with({ text: 'Back to session' }))).toBeTruthy();
    expect(await loader.getHarness(RadButtonHarness.with({ text: 'Start' }))).toBeTruthy();
  });

  describe('starting with a session in progress', () => {
    async function openQuestion() {
      const session = inProgress();
      const rendered = await render(session);
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      await (await rendered.loader.getHarness(RadButtonHarness.with({ text: 'Start' }))).click();
      const dialog = await rendered.documentLoader.getHarness(
        RadDialogHarness.with({ titleText: 'You have a session in progress' }),
      );
      const choose = async (text: string) => {
        await (await rendered.documentLoader.getHarness(RadButtonHarness.with({ text }))).click();
        await settle();
      };
      return { ...rendered, session, navigate, dialog, choose };
    }

    it('asks first, naming the session in progress', async () => {
      const { dialog } = await openQuestion();

      expect(await dialog.getText()).toContain('Push day: 0 of 3 sets logged. Finish it or discard it');
    });

    it('goes back to the session in progress, starting nothing', async () => {
      const { navigate, choose } = await openQuestion();

      await choose('Back to session');

      expect(navigate).toHaveBeenCalledWith(['/session']);
    });

    it('discards the session in progress on its version, then starts the routine', async () => {
      const { fixture, session, navigate, choose } = await openQuestion();

      await choose('Discard and start new');
      httpTesting
        .expectOne({ method: 'DELETE', url: `/api/sessions/${session.id}?version=2` })
        .flush(null, { status: 204, statusText: 'No Content' });
      await settle();
      httpTesting.expectOne(`/api/sessions/start/${pushDay.id}`).flush(pushDayStart);
      await settle();
      const save = httpTesting.expectOne((request) => request.method === 'PUT');
      const body = save.request.body as SessionRequest;
      expect(save.request.url).not.toContain(session.id);
      save.flush({ ...startSession(pushDayStart, body.startedAt, body.timeZone), version: 1 });
      await settle();
      await fixture.whenStable();

      expect(navigate).toHaveBeenCalledWith(['/session']);
    });

    it('keeps a session changed on another device since, and shows that version instead', async () => {
      const { fixture, element, session, navigate, choose } = await openQuestion();
      const changed = { ...session, version: 3, exercises: [] };

      await choose('Discard and start new');
      httpTesting
        .expectOne({ method: 'DELETE', url: `/api/sessions/${session.id}?version=2` })
        .flush({ status: 409, reason: 'STALE_VERSION', session: changed }, { status: 409, statusText: 'Conflict' });
      await settle();
      await fixture.whenStable();

      expect(element.textContent).toContain("This session changed on another device, so it wasn't discarded.");
      expect(element.textContent).toContain('0 of 0 sets logged');
      expect(navigate).not.toHaveBeenCalled();
    });
  });
});
