import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
import { RadDialogHarness } from '@rrzadca/radinf-ui/dialog/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import type { RoutineResponse, SessionRequest, SessionStartResponse } from '@workouterr/api-client';
import english from '../../../../public/i18n/en.json';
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

  async function render(inProgress: unknown) {
    const fixture = TestBed.createComponent(Home);
    fixture.detectChanges();
    httpTesting.expectOne('/api/routines?archived=false').flush([pushDay]);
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
