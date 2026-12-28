import { type HttpRequest, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
import { RadDialog } from '@rrzadca/radinf-ui/dialog';
import { RadDialogHarness } from '@rrzadca/radinf-ui/dialog/testing';
import { RadFormInputCheckboxHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-checkbox/testing';
import { RadFormInputTextHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-text/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import {
  type ExerciseResponse,
  routineEntryRequestRestSecondsDefault,
  type RoutineRequest,
  type RoutineResponse,
  type SessionRequest,
  type SessionStartResponse,
} from '@workouterr/api-client';
import english from '../../../../../public/i18n/en.json';
import { appIcons } from '../../../core/icons';
import { extraExerciseSets, LiveSession } from '../services/live-session';
import { addExtraExercise, addSet, logSet, startSession } from '../services/session-changes';
import {
  FinishSessionDialog,
  type FinishSessionDialogData,
  type FinishSessionDialogResult,
} from './finish-session-dialog';

// Opens the dialog the way the session page does.
@Component({ template: '' })
class DialogHost {}

const farmersWalk: ExerciseResponse = {
  id: '1d0c7a52-0b8e-4a55-9b3e-5b1f8f0a1a03',
  name: "Farmer's walk",
  description: null,
  metrics: 'WEIGHT_TIME',
  weightStep: 2,
  timeStepSeconds: 5,
  perSide: false,
  muscleGroups: ['FOREARMS'],
  isArchived: false,
};

const legDay: SessionStartResponse = {
  routineId: '7a1c2b3d-0000-4000-8000-000000000002',
  routineName: 'Leg day',
  entries: [],
};

const legDayRoutine: RoutineResponse = {
  id: legDay.routineId,
  name: legDay.routineName,
  description: null,
  isArchived: false,
  entries: [],
};

describe('FinishSessionDialog', () => {
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    // jsdom has no matchMedia; ThemeService (behind the account settings LiveSession reaches) asks it the system theme.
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
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRadIcons(appIcons)],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  // The next request the filter matches, once the work before it is done.
  async function nextRequest(match: (request: HttpRequest<unknown>) => boolean) {
    for (let attempt = 0; attempt < 50; attempt++) {
      const found = httpTesting.match(match);
      if (found.length > 0) {
        return found[0];
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error('No such request.');
  }

  it('saves a weight + time extra into the routine with the time ladder it was given', async () => {
    // A farmer's walk added as an extra and done once.
    const started = startSession(legDay, new Date().toISOString(), 'Europe/Warsaw');
    const withExtra = addExtraExercise(
      started,
      {
        exerciseId: farmersWalk.id,
        exerciseName: farmersWalk.name,
        target: { weight: 24, reps: null, timeSeconds: 45 },
      },
      extraExerciseSets,
    );
    const extra = withExtra.exercises[0];
    const session = { ...logSet(withExtra, extra.id, extra.sets[0].id, new Date().toISOString()), version: 1 };
    const liveSession = TestBed.inject(LiveSession);
    liveSession.start.set(legDay);
    liveSession.session.set(session);

    const fixture = TestBed.createComponent(DialogHost);
    const dialogRef = TestBed.inject(RadDialog).open<FinishSessionDialogResult, FinishSessionDialogData>(
      FinishSessionDialog,
      { data: { exercises: new Map([[farmersWalk.id, farmersWalk]]), reason: 'asked' } },
    );
    let result: FinishSessionDialogResult | undefined;
    dialogRef.closed.subscribe((closedWith) => (result = closedWith));
    await fixture.whenStable();
    const loader = await TestbedHarnessEnvironment.documentRootLoader(fixture).getHarness(RadDialogHarness);

    // It starts at the scope's 30 / 45 / 60 s, and takes a rung typed as m:ss.
    const ladder = document.querySelector('ul[aria-label="Time ladder"]');
    expect(ladder?.textContent?.replace(/\s+/g, ' ').trim()).toBe('30 s 45 s 1:00');
    const rung = await loader.getHarness(RadFormInputTextHarness.with({ ancestor: 'app-ladder-editor' }));
    await rung.setValue('1:30');
    await rung.blur();
    await fixture.whenStable();
    expect(ladder?.textContent?.replace(/\s+/g, ' ').trim()).toBe('30 s 45 s 1:00 1:30');

    await (await loader.getHarness(RadButtonHarness.with({ text: 'Finish session' }))).click();
    const finish = await nextRequest((request) => request.method === 'PUT' && request.url.startsWith('/api/sessions/'));
    const finished = finish.request.body as SessionRequest;
    finish.flush({ ...session, finishedAt: finished.finishedAt, version: 2 });
    (
      await nextRequest((request) => request.method === 'GET' && request.url === `/api/routines/${legDay.routineId}`)
    ).flush(legDayRoutine);
    const update = await nextRequest(
      (request) => request.method === 'PUT' && request.url === `/api/routines/${legDay.routineId}`,
    );
    const body = update.request.body as RoutineRequest;
    expect(body.entries).toEqual([
      {
        exerciseId: farmersWalk.id,
        sets: extraExerciseSets,
        restSeconds: routineEntryRequestRestSecondsDefault,
        repLadder: null,
        timeLadder: [30, 45, 60, 90],
      },
    ]);
    update.flush({ ...legDayRoutine, entries: [] });
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(result).toBe('finished');
  });

  // Task 114: a routine with 3 sets of bench press, all logged, with or without a fourth.
  describe('a changed number of sets', () => {
    const benchPress: ExerciseResponse = {
      ...farmersWalk,
      id: '1d0c7a52-0b8e-4a55-9b3e-5b1f8f0a1a01',
      name: 'Bench press',
      metrics: 'WEIGHT_REPS',
      weightStep: 2.5,
      timeStepSeconds: null,
    };
    const entryId = '9e1f2a3b-0000-4000-8000-000000000001';
    const pushDay: SessionStartResponse = {
      routineId: legDay.routineId,
      routineName: 'Push day',
      entries: [
        {
          routineEntryId: entryId,
          exerciseId: benchPress.id,
          exerciseName: benchPress.name,
          metrics: benchPress.metrics,
          sets: 3,
          restSeconds: 120,
          targetWeight: 40,
          targetReps: 10,
          targetTimeSeconds: null,
          previous: null,
        },
      ],
    };
    const pushDayRoutine: RoutineResponse = {
      ...legDayRoutine,
      name: 'Push day',
      entries: [{ id: entryId, exerciseId: benchPress.id, sets: 3, restSeconds: 120, repLadder: [8, 10, 12] }],
    };

    async function openAfter(addedSets: number) {
      let session = startSession(pushDay, new Date().toISOString(), 'Europe/Warsaw');
      const { id } = session.exercises[0];
      for (let added = 0; added < addedSets; added++) {
        session = addSet(session, id);
      }
      for (const set of session.exercises[0].sets) {
        session = logSet(session, id, set.id, new Date().toISOString());
      }
      session = { ...session, version: 1 };
      const liveSession = TestBed.inject(LiveSession);
      liveSession.start.set(pushDay);
      liveSession.session.set(session);

      const fixture = TestBed.createComponent(DialogHost);
      const closedWith = vi.fn();
      TestBed.inject(RadDialog)
        .open<FinishSessionDialogResult, FinishSessionDialogData>(FinishSessionDialog, {
          data: { exercises: new Map([[benchPress.id, benchPress]]), reason: 'asked' },
        })
        .closed.subscribe(closedWith);
      await fixture.whenStable();
      const dialog = await TestbedHarnessEnvironment.documentRootLoader(fixture).getHarness(RadDialogHarness);
      const press = async (text: string) => (await dialog.getHarness(RadButtonHarness.with({ text }))).click();
      const finish = async () => {
        await press('Finish session');
        const request = await nextRequest(({ method, url }) => method === 'PUT' && url.startsWith('/api/sessions/'));
        const { finishedAt } = request.request.body as SessionRequest;
        request.flush({ ...session, finishedAt, version: 2 });
      };
      return { dialog, fixture, closedWith, press, finish };
    }

    const savesRoutine = ({ method, url }: HttpRequest<unknown>) =>
      method === 'PUT' && url === `/api/routines/${pushDay.routineId}`;
    const readsRoutine = ({ method, url }: HttpRequest<unknown>) =>
      method === 'GET' && url === `/api/routines/${pushDay.routineId}`;

    // AC-6 and AC-7
    it('is offered unticked, and left so it changes no routine', async () => {
      const { dialog, closedWith, finish } = await openAfter(1);

      const boxes = await dialog.getAllHarnesses(RadFormInputCheckboxHarness);
      expect(boxes).toHaveLength(1);
      expect(await boxes[0].isChecked()).toBe(false);
      const offer = document.querySelector('section[aria-label="Save into Push day?"]');
      expect(offer?.textContent).toContain('Bench press');
      expect(offer?.textContent).toContain('4 sets instead of 3');

      await finish();
      // Closed without a routine request: `afterEach` verifies that none is open.
      await vi.waitFor(() => expect(closedWith).toHaveBeenCalledWith('finished'));
    });

    // AC-8
    it('is saved once ticked, and tried again when only the routine failed', async () => {
      const { dialog, fixture, closedWith, press, finish } = await openAfter(1);
      await (await dialog.getHarness(RadFormInputCheckboxHarness)).check();

      await finish();
      (await nextRequest(readsRoutine)).flush(pushDayRoutine);
      (await nextRequest(savesRoutine)).flush(null, { status: 500, statusText: 'Server error' });
      await vi.waitFor(async () => {
        await fixture.whenStable();
        expect(document.body.textContent).toContain("The session is finished, but the routine wasn't updated.");
      });
      expect(closedWith).not.toHaveBeenCalled();

      await press('Try again');
      (await nextRequest(readsRoutine)).flush(pushDayRoutine);
      const update = await nextRequest(savesRoutine);
      expect((update.request.body as RoutineRequest).entries).toEqual([
        {
          id: entryId,
          exerciseId: benchPress.id,
          sets: 4,
          restSeconds: 120,
          repLadder: [8, 10, 12],
          timeLadder: null,
        },
      ]);
      update.flush(pushDayRoutine);
      await vi.waitFor(() => expect(closedWith).toHaveBeenCalledWith('finished'));
    });

    // AC-9
    it('asks nothing when nothing changed', async () => {
      const { dialog } = await openAfter(0);

      expect(await dialog.getAllHarnesses(RadFormInputCheckboxHarness)).toHaveLength(0);
      expect(document.querySelector('section[aria-label="Save into Push day?"]')).toBeNull();
    });
  });
});
