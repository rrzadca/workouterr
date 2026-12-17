import { HttpRequest, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type {
  ExercisePrefillResponse,
  ExerciseResponse,
  SessionPreloadResponse,
  SessionRequest,
  SessionResponse,
  SessionStartResponse,
} from '@workouterr/api-client';
import { AuthService } from '../../../core/auth/auth';
import { loginEndedInterceptor } from '../../../core/auth/login-ended-interceptor';
import { Connectivity } from '../../../core/offline/connectivity';
import { OfflineStore } from '../../../core/offline/offline-store';
import { forgottenAfterMs, LiveSession, retryDelayMs, saveDelayMs } from './live-session';
import { changeTarget, logSet } from './session-changes';
import type {
  SessionConflictChoice,
  SessionConflictDialogData,
} from '../session-conflict-dialog/session-conflict-dialog';
import { SessionConflictPrompt } from './session-conflict-prompt';
import { SessionPreload } from './session-preload';

const pushDay: SessionStartResponse = {
  routineId: '7a1c2b3d-0000-4000-8000-000000000001',
  routineName: 'Push day',
  entries: [
    {
      routineEntryId: '7a1c2b3d-0000-4000-8000-0000000000e1',
      exerciseId: '1d0c7a52-0b8e-4a55-9b3e-5b1f8f0a1a01',
      exerciseName: 'Bench press',
      metrics: 'WEIGHT_REPS',
      sets: 2,
      restSeconds: 120,
      targetWeight: 40,
      targetReps: 10,
      targetTimeSeconds: null,
      previous: null,
    },
  ],
};

// The API's answer to a save: the session as sent, with the next version.
function stored(id: string, request: SessionRequest, version: number): SessionResponse {
  return {
    id,
    version,
    startedAt: request.startedAt,
    timeZone: request.timeZone,
    finishedAt: request.finishedAt ?? null,
    routineId: request.routineId,
    routineName: pushDay.routineName,
    planName: null,
    planEntryId: null,
    exercises: request.exercises.map((exercise) => ({
      id: exercise.id,
      exerciseId: exercise.exerciseId,
      exerciseName: pushDay.entries[0].exerciseName,
      kind: exercise.kind,
      routineEntryId: exercise.routineEntryId ?? null,
      targetWeight: exercise.targetWeight ?? null,
      targetReps: exercise.targetReps ?? null,
      targetTimeSeconds: exercise.targetTimeSeconds ?? null,
      mark: exercise.mark ?? null,
      note: exercise.note ?? null,
      sets: exercise.sets.map((set) => ({
        id: set.id,
        weight: set.weight ?? null,
        reps: set.reps ?? null,
        timeSeconds: set.timeSeconds ?? null,
        loggedAt: set.loggedAt ?? null,
      })),
    })),
  };
}

// Answers the conflict dialog with the given choices in turn, and keeps what it was asked.
function fakeConflictPrompt(...choices: SessionConflictChoice[]) {
  const asked: SessionConflictDialogData[] = [];
  return {
    asked,
    answer: (...more: SessionConflictChoice[]) => choices.push(...more),
    prompt: {
      ask: (data: SessionConflictDialogData) => {
        asked.push(data);
        const choice = choices.shift();
        return choice ? Promise.resolve(choice) : new Promise<SessionConflictChoice>(() => undefined);
      },
    },
  };
}

describe('LiveSession', () => {
  let liveSession: LiveSession;
  let http: HttpTestingController;
  let conflicts: ReturnType<typeof fakeConflictPrompt>;
  // Nobody is known to be logged in (nothing is kept in IndexedDB); the login ends when a spec says so.
  const loginExpired = signal(false);

  beforeEach(() => {
    vi.useFakeTimers();
    // jsdom has no matchMedia; ThemeService (behind the account settings the rest timer reads) asks it the system theme.
    window.matchMedia = vi.fn(() => ({
      matches: false,
      addEventListener: vi.fn(),
    })) as unknown as typeof window.matchMedia;
    TestBed.configureTestingModule({
      // Transloco for LanguageService, also behind the account settings.
      imports: [TranslocoTestingModule.forRoot({ langs: { en: {} } })],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { currentUser: signal(undefined), loginExpired } },
        { provide: SessionConflictPrompt, useFactory: () => conflicts.prompt },
      ],
    });
    loginExpired.set(false);
    conflicts = fakeConflictPrompt();
    liveSession = TestBed.inject(LiveSession);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    // Real timers first: a failed check must not leave the next tests on fake ones.
    vi.useRealTimers();
    http.verify();
  });

  // Lets the awaited requests and answers move on.
  const settle = () => vi.advanceTimersByTimeAsync(0);

  // Starts a session; its first save (version 0) is answered with version 1.
  async function begin() {
    const started = liveSession.begin(pushDay.routineId);
    http.expectOne(`/api/sessions/start/${pushDay.routineId}`).flush(pushDay);
    await settle();
    const firstSave = http.expectOne((request) => request.method === 'PUT');
    const body = firstSave.request.body as SessionRequest;
    expect(body.version).toBe(0);
    const id = firstSave.request.url.split('/').pop() ?? '';
    firstSave.flush(stored(id, body, 1));
    expect(await started).toBe(true);
  }

  function logFirstSet(index = 0) {
    liveSession.change((session) => {
      const bench = session.exercises[0];
      return logSet(session, bench.id, bench.sets[index].id, '2026-11-28T17:05:00.000Z');
    });
  }

  it('saves a new session at once, then holds the version the API answered', async () => {
    await begin();

    expect(liveSession.session()?.version).toBe(1);
    expect(liveSession.saveState()).toBe('saved');
  });

  it('saves changes once they stop, in one save based on the last version', async () => {
    await begin();

    logFirstSet(0);
    await vi.advanceTimersByTimeAsync(saveDelayMs - 100);
    logFirstSet(1);
    expect(liveSession.saveState()).toBe('saving');
    await vi.advanceTimersByTimeAsync(saveDelayMs - 100);
    http.expectNone((request) => request.method === 'PUT');

    await vi.advanceTimersByTimeAsync(100);
    const save = http.expectOne((request) => request.method === 'PUT');
    const body = save.request.body as SessionRequest;
    expect(body.version).toBe(1);
    expect(body.exercises[0].sets.every((set) => set.loggedAt)).toBe(true);
    save.flush(stored(liveSession.session()?.id ?? '', body, 2));
    await settle();

    expect(liveSession.session()?.version).toBe(2);
    expect(liveSession.saveState()).toBe('saved');
  });

  it('keeps a change made while a save is on its way and saves it next, on the new version', async () => {
    await begin();
    logFirstSet(0);
    await vi.advanceTimersByTimeAsync(saveDelayMs);
    const first = http.expectOne((request) => request.method === 'PUT');

    logFirstSet(1);
    await vi.advanceTimersByTimeAsync(saveDelayMs);
    // Still one save at a time.
    http.expectNone((request) => request.method === 'PUT');
    first.flush(stored(liveSession.session()?.id ?? '', first.request.body as SessionRequest, 2));
    await settle();

    expect(liveSession.session()?.exercises[0].sets[1].loggedAt).not.toBeNull();
    await vi.advanceTimersByTimeAsync(saveDelayMs);
    const second = http.expectOne((request) => request.method === 'PUT');
    expect((second.request.body as SessionRequest).version).toBe(2);
    second.flush(stored(liveSession.session()?.id ?? '', second.request.body as SessionRequest, 3));
    await settle();
    expect(liveSession.saveState()).toBe('saved');
  });

  it('sends a change waiting behind a save at once when the page is hidden', async () => {
    await begin();
    logFirstSet(0);
    await vi.advanceTimersByTimeAsync(saveDelayMs);
    const first = http.expectOne((request) => request.method === 'PUT');

    logFirstSet(1);
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    // Still one save at a time: the hidden page waits for the answer, not for the usual delay.
    http.expectNone((request) => request.method === 'PUT');
    first.flush(stored(liveSession.session()?.id ?? '', first.request.body as SessionRequest, 2));
    await settle();

    const second = http.expectOne((request) => request.method === 'PUT');
    expect((second.request.body as SessionRequest).version).toBe(2);
    expect((second.request.body as SessionRequest).exercises[0].sets[1].loggedAt).not.toBeNull();
    second.flush(stored(liveSession.session()?.id ?? '', second.request.body as SessionRequest, 3));
    await settle();
    expect(liveSession.saveState()).toBe('saved');
    visibility.mockRestore();
  });

  it('discards the session on the version a save on its way left, dropping a change not sent yet', async () => {
    await begin();
    logFirstSet(0);
    await vi.advanceTimersByTimeAsync(saveDelayMs);
    const save = http.expectOne((request) => request.method === 'PUT');
    logFirstSet(1);

    const discarded = liveSession.discard();
    await settle();
    http.expectNone((request) => request.method === 'DELETE');
    const id = liveSession.session()?.id ?? '';
    save.flush(stored(id, save.request.body as SessionRequest, 2));
    await settle();
    http.expectOne({ method: 'DELETE', url: `/api/sessions/${id}?version=2` }).flush(null, {
      status: 204,
      statusText: 'No Content',
    });

    expect(await discarded).toBe(true);
    expect(liveSession.session()).toBeNull();
    await vi.advanceTimersByTimeAsync(saveDelayMs);
    http.expectNone((request) => request.method === 'PUT');
  });

  it('says a save failed and sends it again on "Try again"', async () => {
    await begin();
    logFirstSet();
    await vi.advanceTimersByTimeAsync(saveDelayMs);
    http
      .expectOne((request) => request.method === 'PUT')
      .flush(null, { status: 500, statusText: 'Internal Server Error' });
    await settle();
    expect(liveSession.saveState()).toBe('failed');

    liveSession.saveNow();
    const retry = http.expectOne((request) => request.method === 'PUT');
    expect((retry.request.body as SessionRequest).version).toBe(1);
    retry.flush(stored(liveSession.session()?.id ?? '', retry.request.body as SessionRequest, 2));
    await settle();
    expect(liveSession.saveState()).toBe('saved');
  });

  it('stops saving after a conflict', async () => {
    await begin();
    logFirstSet();
    await vi.advanceTimersByTimeAsync(saveDelayMs);
    const save = http.expectOne((request) => request.method === 'PUT');
    const session = liveSession.session();
    save.flush(
      { status: 409, reason: 'STALE_VERSION', session: { ...session, version: 5 } },
      { status: 409, statusText: 'Conflict' },
    );
    await settle();
    expect(liveSession.saveState()).toBe('conflict');

    logFirstSet(1);
    await vi.advanceTimersByTimeAsync(saveDelayMs);
    http.expectNone((request) => request.method === 'PUT');
  });

  it('loads the session in progress from another device when starting one is refused', async () => {
    const started = liveSession.begin(pushDay.routineId);
    http.expectOne(`/api/sessions/start/${pushDay.routineId}`).flush(pushDay);
    await settle();
    const save = http.expectOne((request) => request.method === 'PUT');
    const other = stored('00000000-0000-4000-8000-0000000000aa', save.request.body as SessionRequest, 4);
    save.flush({ status: 409, reason: 'ANOTHER_IN_PROGRESS', session: other }, { status: 409, statusText: 'Conflict' });
    await settle();
    http.expectOne('/api/sessions/in-progress').flush(other);
    await settle();
    http.expectOne(`/api/sessions/start/${pushDay.routineId}`).flush(pushDay);

    expect(await started).toBe(false);
    expect(liveSession.session()?.id).toBe(other.id);
  });

  describe('sync', () => {
    const isSave = (request: HttpRequest<unknown>) => request.method === 'PUT';
    const otherId = '00000000-0000-4000-8000-0000000000aa';

    // The change waiting is saved, and the API answers that save as given.
    async function saveAnswering(answer: (save: ReturnType<typeof http.expectOne>) => void) {
      logFirstSet();
      await vi.advanceTimersByTimeAsync(saveDelayMs);
      const save = http.expectOne(isSave);
      answer(save);
      await settle();
      return save.request.body as SessionRequest;
    }

    function conflict(reason: 'STALE_VERSION' | 'ANOTHER_IN_PROGRESS', session: SessionResponse) {
      return (save: ReturnType<typeof http.expectOne>) =>
        save.flush({ status: 409, reason, session }, { status: 409, statusText: 'Conflict' });
    }

    // Another device's version of the session: its first set logged at another time, saved up to version 7.
    function changedElsewhere(finishedAt: string | null = null): SessionResponse {
      const session = liveSession.session()!;
      const bench = session.exercises[0];
      return { ...logSet(session, bench.id, bench.sets[1].id, '2026-11-28T17:30:00.000Z'), version: 7, finishedAt };
    }

    it('tries again after a growing wait while the API is out of reach, and sooner again once it answers', async () => {
      await begin();
      await saveAnswering((save) => save.error(new ProgressEvent('error')));
      expect(liveSession.saveState()).toBe('offline');

      await vi.advanceTimersByTimeAsync(retryDelayMs(0) - 1);
      http.expectNone(isSave);
      await vi.advanceTimersByTimeAsync(1);
      http.expectOne(isSave).flush(null, { status: 503, statusText: 'Service Unavailable' });
      await settle();

      await vi.advanceTimersByTimeAsync(retryDelayMs(1) - 1);
      http.expectNone(isSave);
      await vi.advanceTimersByTimeAsync(1);
      const retry = http.expectOne(isSave);
      expect((retry.request.body as SessionRequest).version).toBe(1);
      retry.flush(stored(liveSession.session()!.id, retry.request.body as SessionRequest, 2));
      await settle();
      expect(liveSession.saveState()).toBe('saved');

      // The count starts again: the next failure waits the shortest time.
      await saveAnswering((save) => save.flush(null, { status: 500, statusText: 'Internal Server Error' }));
      expect(liveSession.saveState()).toBe('failed');
      await vi.advanceTimersByTimeAsync(retryDelayMs(0));
      const again = http.expectOne(isSave);
      again.flush(stored(liveSession.session()!.id, again.request.body as SessionRequest, 3));
      await settle();
      expect(liveSession.saveState()).toBe('saved');
    });

    it('waits for the next login after a 401 instead of trying again, then sends the change', async () => {
      await begin();
      loginExpired.set(true);
      await saveAnswering((save) => save.flush(null, { status: 401, statusText: 'Unauthorized' }));

      expect(liveSession.saveState()).toBe('offline');
      await vi.advanceTimersByTimeAsync(retryDelayMs(10) * 3);
      http.expectNone(isSave);

      loginExpired.set(false);
      TestBed.tick();
      const save = http.expectOne(isSave);
      expect((save.request.body as SessionRequest).exercises[0].sets[0].loggedAt).not.toBeNull();
      save.flush(stored(liveSession.session()!.id, save.request.body as SessionRequest, 2));
      await settle();
      expect(liveSession.saveState()).toBe('saved');
    });

    it('drops a retry already waiting when the login ends, and sends the change after the next login', async () => {
      await begin();
      await saveAnswering((save) => save.flush(null, { status: 503, statusText: 'Service Unavailable' }));

      loginExpired.set(true);
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(retryDelayMs(10) * 3);
      http.expectNone(isSave);

      loginExpired.set(false);
      TestBed.tick();
      const save = http.expectOne(isSave);
      save.flush(stored(liveSession.session()!.id, save.request.body as SessionRequest, 2));
      await settle();
      expect(liveSession.saveState()).toBe('saved');
    });

    it('sends nothing when finishing while the conflict dialog is open, and asks only once', async () => {
      await begin();
      // The dialog stays open: no answer is given.
      await saveAnswering(conflict('STALE_VERSION', changedElsewhere('2026-11-28T18:00:00.000Z')));

      await expect(liveSession.finish('2026-11-28T18:30:00.000Z')).rejects.toBeDefined();
      await vi.advanceTimersByTimeAsync(retryDelayMs(10));
      http.expectNone(isSave);
      expect(conflicts.asked).toHaveLength(1);
      expect(liveSession.saveState()).toBe('conflict');
    });

    it("keeps this device's version over a newer one from another device, saved on that version", async () => {
      await begin();
      conflicts.answer('keepMine');
      const other = changedElsewhere();
      const mine = await saveAnswering(conflict('STALE_VERSION', other));

      expect(conflicts.asked).toEqual([{ kind: 'changedElsewhere', mine: expect.anything(), other }]);
      const overwrite = http.expectOne(isSave);
      const body = overwrite.request.body as SessionRequest;
      expect(body.version).toBe(7);
      expect(body.exercises).toEqual(mine.exercises);
      overwrite.flush(stored(liveSession.session()!.id, body, 8));
      await settle();
      expect(liveSession.saveState()).toBe('saved');
      expect(liveSession.session()?.version).toBe(8);
    });

    it("loads the other device's version when the user takes it, dropping this device's change", async () => {
      await begin();
      conflicts.answer('takeOther');
      const other = changedElsewhere();
      await saveAnswering(conflict('STALE_VERSION', other));

      expect(liveSession.session()).toEqual(other);
      expect(liveSession.saveState()).toBe('saved');
      await vi.advanceTimersByTimeAsync(retryDelayMs(10));
      http.expectNone(isSave);
    });

    it("keeps this device's sets as a new session when another device finished it", async () => {
      await begin();
      conflicts.answer('keepMine');
      const oldId = liveSession.session()!.id;
      const mine = await saveAnswering(conflict('STALE_VERSION', changedElsewhere('2026-11-28T18:00:00.000Z')));

      const copy = http.expectOne(isSave);
      const body = copy.request.body as SessionRequest;
      expect(copy.request.url).not.toContain(oldId);
      expect(body.version).toBe(0);
      expect(body.exercises.map((exercise) => exercise.sets.map((set) => set.loggedAt))).toEqual(
        mine.exercises.map((exercise) => exercise.sets.map((set) => set.loggedAt)),
      );
      copy.flush(stored(copy.request.url.split('/').pop()!, body, 1));
      await settle();
      expect(liveSession.session()?.id).not.toBe(oldId);
      expect(liveSession.saveState()).toBe('saved');
    });

    it('asks about a session discarded on another device: kept as a new one, or discarded here too', async () => {
      await begin();
      conflicts.answer('keepMine');
      await saveAnswering((save) => save.flush(null, { status: 404, statusText: 'Not Found' }));

      expect(conflicts.asked[0]).toMatchObject({ kind: 'discardedElsewhere', other: null });
      const copy = http.expectOne(isSave);
      expect((copy.request.body as SessionRequest).version).toBe(0);
      copy.flush(stored(copy.request.url.split('/').pop()!, copy.request.body as SessionRequest, 1));
      await settle();

      conflicts.answer('takeOther');
      await saveAnswering((save) => save.flush(null, { status: 404, statusText: 'Not Found' }));
      expect(liveSession.session()).toBeNull();
    });

    describe('a session started offline while another was in progress elsewhere', () => {
      // Started without a connection; once it is back, its first save finds the other session.
      async function beginOfflineThenReconnect() {
        const started = liveSession.begin(pushDay.routineId);
        http.expectOne(`/api/sessions/start/${pushDay.routineId}`).flush(pushDay);
        await settle();
        http.expectOne(isSave).error(new ProgressEvent('error'));
        await started;
        logFirstSet();
        await vi.advanceTimersByTimeAsync(retryDelayMs(0));
        const save = http.expectOne(isSave);
        const body = save.request.body as SessionRequest;
        const other = {
          ...stored(otherId, body, 3),
          startedAt: '2026-11-28T08:00:00.000Z',
          exercises: stored(otherId, body, 3).exercises.map((exercise) => ({
            ...exercise,
            id: `${exercise.id.slice(0, -2)}ee`,
            sets: exercise.sets.map((set) => ({ ...set, id: `${set.id.slice(0, -2)}ee` })),
          })),
        };
        conflict('ANOTHER_IN_PROGRESS', other)(save);
        await settle();
        return other;
      }

      it('discards the other one at the version shown, then saves this one', async () => {
        conflicts.answer('keepMine');
        const other = await beginOfflineThenReconnect();

        expect(conflicts.asked[0]).toMatchObject({ kind: 'anotherInProgress', other: { id: otherId } });
        http.expectOne({ method: 'DELETE', url: `/api/sessions/${otherId}?version=3` }).flush(null, {
          status: 204,
          statusText: 'No Content',
        });
        await settle();
        const save = http.expectOne(isSave);
        expect(save.request.url).not.toContain(other.id);
        expect((save.request.body as SessionRequest).version).toBe(0);
        save.flush(stored(liveSession.session()!.id, save.request.body as SessionRequest, 1));
        await settle();
        expect(liveSession.saveState()).toBe('saved');
      });

      it('finishes the other one at its last logged set, then saves this one', async () => {
        conflicts.answer('finishOther');
        await beginOfflineThenReconnect();

        const finishOther = http.expectOne({ method: 'PUT', url: `/api/sessions/${otherId}` });
        expect((finishOther.request.body as SessionRequest).finishedAt).toBe('2026-11-28T17:05:00.000Z');
        finishOther.flush(stored(otherId, finishOther.request.body as SessionRequest, 4));
        await settle();
        const save = http.expectOne(isSave);
        save.flush(stored(liveSession.session()!.id, save.request.body as SessionRequest, 1));
        await settle();
        expect(liveSession.saveState()).toBe('saved');
      });

      it('asks again when the other one changed before it could be discarded', async () => {
        conflicts.answer('keepMine');
        const other = await beginOfflineThenReconnect();
        const newer = { ...other, version: 5 };
        http
          .expectOne({ method: 'DELETE', url: `/api/sessions/${otherId}?version=3` })
          .flush({ status: 409, reason: 'STALE_VERSION', session: newer }, { status: 409, statusText: 'Conflict' });
        await settle();

        expect(conflicts.asked).toHaveLength(2);
        expect(conflicts.asked[1]).toMatchObject({ kind: 'anotherInProgress', other: { version: 5 } });
      });

      it('saves this one when the other was finished meanwhile', async () => {
        conflicts.answer('finishOther');
        const other = await beginOfflineThenReconnect();
        const finished = { ...other, version: 4, finishedAt: '2026-11-28T09:00:00.000Z' };
        http
          .expectOne({ method: 'PUT', url: `/api/sessions/${otherId}` })
          .flush({ status: 409, reason: 'STALE_VERSION', session: finished }, { status: 409, statusText: 'Conflict' });
        await settle();

        expect(conflicts.asked).toHaveLength(1);
        const save = http.expectOne(isSave);
        save.flush(stored(liveSession.session()!.id, save.request.body as SessionRequest, 1));
        await settle();
        expect(liveSession.saveState()).toBe('saved');
      });

      it('loads the other one when the user discards this one', async () => {
        conflicts.answer('takeOther');
        const other = await beginOfflineThenReconnect();

        expect(liveSession.session()?.id).toBe(other.id);
        expect(liveSession.saveState()).toBe('saved');
        http.expectNone((request) => request.method === 'DELETE');
      });
    });
  });

  describe('mid-session changes and finishing', () => {
    const pullUp: ExerciseResponse = {
      id: '1d0c7a52-0b8e-4a55-9b3e-5b1f8f0a1a09',
      name: 'Pull-up',
      description: null,
      metrics: 'REPS',
      weightStep: null,
      timeStepSeconds: null,
      perSide: false,
      muscleGroups: ['BACK'],
      isArchived: false,
    };
    const pullUpPrefill: ExercisePrefillResponse = {
      exerciseId: pullUp.id,
      targetWeight: null,
      targetReps: 8,
      targetTimeSeconds: null,
      previous: null,
    };

    it('pre-selects increase once each set met the target, until the user chooses', async () => {
      await begin();
      expect(liveSession.session()?.exercises[0].mark).toBe('KEEP');

      logFirstSet(0);
      logFirstSet(1);
      expect(liveSession.session()?.exercises[0].mark).toBe('INCREASE');

      liveSession.chooseMark(liveSession.session()!.exercises[0].id, 'KEEP');
      expect(liveSession.session()?.exercises[0].mark).toBe('KEEP');
      expect(liveSession.chosenMarks().has(liveSession.session()!.exercises[0].id)).toBe(true);

      await vi.advanceTimersByTimeAsync(saveDelayMs);
      const save = http.expectOne((request) => request.method === 'PUT');
      expect((save.request.body as SessionRequest).exercises[0].mark).toBe('KEEP');
      save.flush(stored(liveSession.session()!.id, save.request.body as SessionRequest, 2));
    });

    it('swaps in an exercise from its own last time, fetched first', async () => {
      await begin();

      const swapped = liveSession.swap(liveSession.session()!.exercises[0].id, pullUp);
      http.expectOne(`/api/sessions/prefill/${pullUp.id}`).flush(pullUpPrefill);
      await swapped;

      expect(liveSession.session()?.exercises[0]).toMatchObject({
        exerciseId: pullUp.id,
        kind: 'SWAPPED',
        routineEntryId: pushDay.entries[0].routineEntryId,
        targetReps: 8,
      });
      expect(liveSession.prefills().get(pullUp.id)).toEqual(pullUpPrefill);
      await vi.advanceTimersByTimeAsync(saveDelayMs);
      const save = http.expectOne((request) => request.method === 'PUT');
      save.flush(stored(liveSession.session()!.id, save.request.body as SessionRequest, 2));
    });

    it("changes nothing when the prefill of an added exercise can't be fetched", async () => {
      await begin();

      const added = liveSession.addExtra(pullUp);
      http.expectOne(`/api/sessions/prefill/${pullUp.id}`).error(new ProgressEvent('error'));

      await expect(added).rejects.toBeDefined();
      expect(liveSession.session()?.exercises).toHaveLength(1);
    });

    it('finishes with the finish time at once, after the change waiting, and then holds no session', async () => {
      await begin();
      logFirstSet();

      const finished = liveSession.finish('2026-11-28T18:00:00.000Z');
      await settle();
      const save = http.expectOne((request) => request.method === 'PUT');
      const body = save.request.body as SessionRequest;
      expect(body.finishedAt).toBe('2026-11-28T18:00:00.000Z');
      expect(body.exercises[0].sets[0].loggedAt).not.toBeNull();
      save.flush(stored(liveSession.session()!.id, body, 2));
      await finished;

      expect(liveSession.session()).toBeNull();
      await vi.advanceTimersByTimeAsync(saveDelayMs);
      http.expectNone((request) => request.method === 'PUT');
    });

    it('keeps the session in progress when finishing fails', async () => {
      await begin();

      const finished = liveSession.finish('2026-11-28T18:00:00.000Z');
      await settle();
      http
        .expectOne((request) => request.method === 'PUT')
        .flush(null, { status: 500, statusText: 'Internal Server Error' });

      await expect(finished).rejects.toBeDefined();
      expect(liveSession.session()?.finishedAt).toBeNull();
      expect(liveSession.saveState()).toBe('failed');

      // Tried again like any failed save: the session is kept on the API, to be finished again.
      await vi.advanceTimersByTimeAsync(retryDelayMs(0));
      const retry = http.expectOne((request) => request.method === 'PUT');
      expect((retry.request.body as SessionRequest).finishedAt).toBeNull();
      retry.flush(stored(liveSession.session()!.id, retry.request.body as SessionRequest, 2));
      await settle();
      expect(liveSession.saveState()).toBe('saved');
    });

    it('offers a forgotten session once, when its last logged set is over 3 hours old', async () => {
      await begin();
      const loggedAt = '2026-11-28T17:05:00.000Z';
      expect(liveSession.forgottenSince(new Date(Date.parse(loggedAt) + forgottenAfterMs))).toBeNull();

      logFirstSet();
      const late = new Date(Date.parse(loggedAt) + forgottenAfterMs + 1);
      expect(liveSession.forgottenSince(new Date(Date.parse(loggedAt) + forgottenAfterMs))).toBeNull();
      expect(liveSession.looksForgotten(late)).toBe(true);
      expect(liveSession.forgottenSince(late)).toBe(loggedAt);
      expect(liveSession.forgottenSince(late)).toBeNull();
      expect(liveSession.looksForgotten(late)).toBe(false);

      await vi.advanceTimersByTimeAsync(saveDelayMs);
      const save = http.expectOne((request) => request.method === 'PUT');
      save.flush(stored(liveSession.session()!.id, save.request.body as SessionRequest, 2));
    });
  });
});

// Offline (project scope, Non-functional requirements → flaky connectivity): a logged-in user whose preload is on the
// device. A page load is a new TestBed over the same IndexedDB.
describe('LiveSession offline', () => {
  const userId = '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e01';
  const bench = pushDay.entries[0];
  const preload: SessionPreloadResponse = {
    routines: [
      {
        id: pushDay.routineId,
        name: pushDay.routineName,
        description: null,
        isArchived: false,
        entries: [
          { id: bench.routineEntryId, exerciseId: bench.exerciseId, sets: 2, restSeconds: 120, repLadder: [8, 10] },
        ],
      },
    ],
    exercises: [
      {
        id: bench.exerciseId,
        name: bench.exerciseName,
        description: null,
        metrics: 'WEIGHT_REPS',
        weightStep: 2.5,
        timeStepSeconds: null,
        perSide: false,
        muscleGroups: ['CHEST'],
        isArchived: false,
      },
    ],
    activePlan: null,
    history: [],
  };

  let liveSession: LiveSession;
  let http: HttpTestingController;
  let conflicts: ReturnType<typeof fakeConflictPrompt>;

  // A page load: the user logged in, the preload asked for (and stored) with the first `load`.
  async function loadPage() {
    TestBed.resetTestingModule();
    conflicts = fakeConflictPrompt();
    TestBed.configureTestingModule({
      imports: [TranslocoTestingModule.forRoot({ langs: { en: {} } })],
      providers: [
        // The app's 401 handling: an ended login with unsent data keeps the page and asks to log in again.
        provideHttpClient(withInterceptors([loginEndedInterceptor])),
        provideHttpClientTesting(),
        { provide: SessionConflictPrompt, useFactory: () => conflicts.prompt },
      ],
    });
    liveSession = TestBed.inject(LiveSession);
    http = TestBed.inject(HttpTestingController);
    const loggingIn = TestBed.inject(AuthService).loadCurrentUser();
    http.expectOne('/api/auth/me').flush({ id: userId, email: 'me@example.com' });
    await loggingIn;
  }

  // Lets IndexedDB and the awaited requests move on (fake-indexeddb answers on real timers).
  const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

  // Waits until a request matching the filter is made, as IndexedDB reads come before it.
  async function nextRequest(match: (request: HttpRequest<unknown>) => boolean) {
    for (let attempt = 0; attempt < 50; attempt++) {
      const found = http.match(match);
      if (found.length > 0) {
        return found[0];
      }
      await settle();
    }
    throw new Error('No such request.');
  }

  const isSave = (request: HttpRequest<unknown>) => request.method === 'PUT';
  const offline = new ProgressEvent('error');

  // The first load: the preload arrives, and no session is in progress.
  async function loadWithPreload() {
    const loaded = liveSession.load();
    (await nextRequest((request) => request.url === '/api/sessions/preload')).flush(preload);
    (await nextRequest((request) => request.url === '/api/sessions/in-progress')).flush(null, {
      status: 204,
      statusText: 'No Content',
    });
    return loaded;
  }

  // Starts Push day with no connection: its first save can't reach the API.
  async function beginOffline() {
    const started = liveSession.begin(pushDay.routineId);
    (await nextRequest(isSave)).error(offline);
    expect(await started).toBe(true);
  }

  function logBothSets() {
    liveSession.change((session) =>
      session.exercises[0].sets.reduce(
        (changed, set) => logSet(changed, changed.exercises[0].id, set.id, '2026-11-28T17:05:00.000Z'),
        session,
      ),
    );
  }

  beforeEach(async () => {
    window.matchMedia = vi.fn(() => ({
      matches: false,
      addEventListener: vi.fn(),
    })) as unknown as typeof window.matchMedia;
    await loadPage();
  });

  afterEach(() => {
    // Logged in, the account's settings may be asked for (the rest timer reads them): not what these tests check.
    http.match('/api/settings');
    http.verify();
  });

  it('starts from the preload without a connection, and keeps the session on the device', async () => {
    await loadWithPreload();

    await beginOffline();

    // No start data was asked for: the preload had it.
    http.expectNone(`/api/sessions/start/${pushDay.routineId}`);
    expect(liveSession.saveState()).toBe('offline');
    expect(liveSession.session()).toMatchObject({ version: 0, routineName: 'Push day' });
    expect(liveSession.session()?.exercises[0].sets).toHaveLength(2);
    await settle();
    const stored = await TestBed.inject(OfflineStore).readLiveSession(userId);
    expect(stored).toMatchObject({ unsaved: true, session: { id: liveSession.session()?.id } });
  });

  it('after a reload, finds the session on the device and sends its changes', async () => {
    await loadWithPreload();
    await beginOffline();
    logBothSets();
    await settle();
    const sessionId = liveSession.session()?.id;
    http.match(isSave);

    await loadPage();
    const loaded = liveSession.load();
    (await nextRequest((request) => request.url === '/api/sessions/preload')).error(offline);
    const save = await nextRequest(isSave);
    const body = save.request.body as SessionRequest;

    // Its own change went first: the API wasn't asked what is in progress.
    http.expectNone('/api/sessions/in-progress');
    expect(await loaded).toMatchObject({ id: sessionId });
    expect(body.version).toBe(0);
    expect(body.exercises[0].sets.every((set) => set.loggedAt)).toBe(true);
    save.flush(stored(sessionId ?? '', body, 1));
    await settle();
    expect(liveSession.saveState()).toBe('saved');
    expect(liveSession.session()?.version).toBe(1);
  });

  it('finishes without a connection, and sends the session once the connection is back', async () => {
    await loadWithPreload();
    await beginOffline();
    logBothSets();

    const finished = liveSession.finish('2026-11-28T18:00:00.000Z');
    (await nextRequest(isSave)).error(offline);

    expect(await finished).toBe('offline');
    expect(liveSession.session()).toBeNull();
    expect(TestBed.inject(SessionPreload).unsent()).toHaveLength(1);
    expect(TestBed.inject(Connectivity).online()).toBe(false);

    window.dispatchEvent(new Event('online'));
    TestBed.tick();
    const save = await nextRequest(isSave);
    const body = save.request.body as SessionRequest;
    expect(body.finishedAt).toBe('2026-11-28T18:00:00.000Z');
    save.flush(stored(save.request.url.split('/').pop() ?? '', body, 1));
    // Sent: the preload is asked for again, and holds it from now on.
    (await nextRequest((request) => request.url === '/api/sessions/preload')).flush(preload);
    await settle();
    expect(TestBed.inject(SessionPreload).finished()).toHaveLength(0);
  });

  it('starts the next session from one finished on the device, its mark applied', async () => {
    await loadWithPreload();
    await beginOffline();
    // 40 kg × 10 is the ladder's top: increase adds the step and starts again at its bottom.
    liveSession.change((session) =>
      changeTarget(session, session.exercises[0].id, { weight: 40, reps: 10, timeSeconds: null }),
    );
    logBothSets();
    expect(liveSession.session()?.exercises[0].mark).toBe('INCREASE');
    const finished = liveSession.finish('2026-11-28T18:00:00.000Z');
    (await nextRequest(isSave)).error(offline);
    await finished;

    await beginOffline();

    expect(liveSession.session()?.exercises[0]).toMatchObject({ targetWeight: 42.5, targetReps: 8 });
    expect(liveSession.entries().get(bench.routineEntryId)?.previous).toMatchObject({
      isFromThisEntry: true,
      sets: [
        { weight: 40, reps: 10, timeSeconds: null },
        { weight: 40, reps: 10, timeSeconds: null },
      ],
    });
  });

  it('discards a session that never reached the API on this device only', async () => {
    await loadWithPreload();
    await beginOffline();

    expect(await liveSession.discard()).toBe(true);

    http.expectNone((request) => request.method === 'DELETE');
    expect(liveSession.session()).toBeNull();
    await settle();
    expect(await TestBed.inject(OfflineStore).readLiveSession(userId)).toBeNull();
  });

  it('finishes on the device when the login has ended, asks to log in over the page, and sends it after', async () => {
    await loadWithPreload();
    const started = liveSession.begin(pushDay.routineId);
    const firstSave = await nextRequest(isSave);
    const id = firstSave.request.url.split('/').pop() ?? '';
    firstSave.flush(stored(id, firstSave.request.body as SessionRequest, 1));
    await started;
    await settle();

    // Every change is saved: only the finish waits when the 401 comes.
    const finished = liveSession.finish('2026-11-28T18:00:00.000Z');
    (await nextRequest(isSave)).flush(null, { status: 401, statusText: 'Unauthorized' });
    expect(await finished).toBe('offline');
    await settle();
    const auth = TestBed.inject(AuthService);
    expect(auth.loginExpired()).toBe(true);
    expect(auth.currentUser()?.id).toBe(userId);
    expect(TestBed.inject(SessionPreload).unsent()).toHaveLength(1);

    const loggingIn = auth.login({ email: 'me@example.com', password: 'correct-horse-battery' });
    http.expectOne('/api/auth/login').flush({ id: userId, email: 'me@example.com' });
    await loggingIn;
    TestBed.tick();
    const resent = await nextRequest(isSave);
    expect(resent.request.body).toMatchObject({ version: 1, finishedAt: '2026-11-28T18:00:00.000Z' });
    resent.flush(stored(id, resent.request.body as SessionRequest, 2));
    (await nextRequest((request) => request.url === '/api/sessions/preload')).flush(preload);
    await settle();
    expect(TestBed.inject(SessionPreload).unsent()).toHaveLength(0);
  });

  it("forgets the previous user's sessions when another user logs in, sending none of them", async () => {
    await loadWithPreload();
    await beginOffline();
    logBothSets();
    const finished = liveSession.finish('2026-11-28T18:00:00.000Z');
    (await nextRequest(isSave)).error(offline);
    await finished;
    await beginOffline();

    const anotherUserId = '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e02';
    const loggingIn = TestBed.inject(AuthService).login({
      email: 'other@example.com',
      password: 'correct-horse-battery',
    });
    http.expectOne('/api/auth/login').flush({ id: anotherUserId, email: 'other@example.com' });
    await loggingIn;
    // The connection comes back in the same moment: forgetting comes first, whatever the effects' order.
    window.dispatchEvent(new Event('online'));
    TestBed.tick();
    await settle();

    http.expectNone(isSave);
    expect(liveSession.session()).toBeNull();
    expect(TestBed.inject(SessionPreload).finished()).toEqual([]);
    expect(TestBed.inject(SessionPreload).preload()).toBeNull();
  });

  describe('a session finished on this device, when it is sent', () => {
    // Finished without a connection, then the connection comes back: resolves with its finishing save.
    async function finishOfflineThenReconnect() {
      await loadWithPreload();
      await beginOffline();
      logBothSets();
      const finished = liveSession.finish('2026-11-28T18:00:00.000Z');
      (await nextRequest(isSave)).error(offline);
      await finished;
      window.dispatchEvent(new Event('online'));
      TestBed.tick();
      return nextRequest(isSave);
    }

    const preloadRequest = (request: HttpRequest<unknown>) => request.url === '/api/sessions/preload';

    it("finishes it over the other device's version when the user keeps this device's", async () => {
      conflicts.answer('keepMine');
      const save = await finishOfflineThenReconnect();
      const id = save.request.url.split('/').pop() ?? '';
      const mine = save.request.body as SessionRequest;
      // Another device had saved it in progress up to version 3.
      const other = { ...stored(id, { ...mine, finishedAt: null }, 3) };
      save.flush({ status: 409, reason: 'STALE_VERSION', session: other }, { status: 409, statusText: 'Conflict' });

      const overwrite = await nextRequest(isSave);
      expect(conflicts.asked[0]).toMatchObject({ kind: 'changedElsewhere', mine: { id }, other: { version: 3 } });
      expect(overwrite.request.body).toEqual({ ...mine, version: 3 });
      overwrite.flush(stored(id, overwrite.request.body as SessionRequest, 4));
      (await nextRequest(preloadRequest)).flush(preload);
      await settle();
      expect(TestBed.inject(SessionPreload).finished()).toHaveLength(0);
    });

    it('drops it from the device when the user agrees it was discarded elsewhere', async () => {
      conflicts.answer('takeOther');
      const save = await finishOfflineThenReconnect();
      save.flush(null, { status: 404, statusText: 'Not Found' });

      (await nextRequest(preloadRequest)).flush(preload);
      await settle();
      expect(conflicts.asked[0]).toMatchObject({ kind: 'discardedElsewhere', other: null });
      expect(TestBed.inject(SessionPreload).finished()).toHaveLength(0);
      expect(await TestBed.inject(OfflineStore).readFinishedSessions(userId)).toEqual([]);
    });

    it('saves it as a new session when it was discarded elsewhere and the user keeps it', async () => {
      conflicts.answer('keepMine');
      const save = await finishOfflineThenReconnect();
      const oldId = save.request.url.split('/').pop() ?? '';
      save.flush(null, { status: 404, statusText: 'Not Found' });

      const copy = await nextRequest(isSave);
      const newId = copy.request.url.split('/').pop() ?? '';
      expect(newId).not.toBe(oldId);
      expect(copy.request.body).toMatchObject({ version: 0, finishedAt: '2026-11-28T18:00:00.000Z' });
      // Until it is sent, the copy waits on the device in place of the old one.
      const waiting = await TestBed.inject(OfflineStore).readFinishedSessions(userId);
      expect(waiting.map((record) => [record.session.id, record.sent])).toEqual([[newId, false]]);
      copy.flush(stored(newId, copy.request.body as SessionRequest, 1));
      (await nextRequest(preloadRequest)).flush(preload);
      await settle();
      expect(TestBed.inject(SessionPreload).unsent()).toHaveLength(0);
    });

    it('keeps it on the device, unasked, if the API ever refuses it for another session in progress', async () => {
      const save = await finishOfflineThenReconnect();
      const other = stored(
        '00000000-0000-4000-8000-0000000000aa',
        { ...(save.request.body as SessionRequest), finishedAt: null },
        3,
      );
      save.flush(
        { status: 409, reason: 'ANOTHER_IN_PROGRESS', session: other },
        { status: 409, statusText: 'Conflict' },
      );
      await settle();

      expect(conflicts.asked).toEqual([]);
      expect(TestBed.inject(SessionPreload).unsent()).toHaveLength(1);
    });

    it('keeps it on the device, unasked, when the login has ended', async () => {
      const save = await finishOfflineThenReconnect();
      save.flush(null, { status: 401, statusText: 'Unauthorized' });
      await settle();

      expect(conflicts.asked).toEqual([]);
      expect(TestBed.inject(SessionPreload).unsent()).toHaveLength(1);
      expect(await TestBed.inject(OfflineStore).hasUnsent(userId)).toBe(true);
    });
  });
});
