import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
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
    } else {
      inProgressRequest.flush(null, { status: 204, statusText: 'No Content' });
    }
    await fixture.whenStable();
    return {
      fixture,
      element: fixture.nativeElement as HTMLElement,
      loader: TestbedHarnessEnvironment.loader(fixture),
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

  it('offers the session in progress instead of starting another', async () => {
    const inProgress = { ...startSession(pushDayStart, new Date().toISOString(), 'Europe/Warsaw'), version: 2 };
    const { element, loader } = await render(inProgress);

    expect(element.textContent).toContain('Session in progress');
    expect(element.textContent).toContain('0 of 3 sets logged');
    expect(await loader.getAllHarnesses(RadButtonHarness.with({ text: 'Start' }))).toHaveLength(0);
    expect(await loader.getHarness(RadButtonHarness.with({ text: 'Back to session' }))).toBeTruthy();
  });
});
