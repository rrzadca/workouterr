import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type {
  ExercisePrefillResponse,
  ExerciseResponse,
  SessionRequest,
  SessionResponse,
  SessionStartResponse,
} from '@workouterr/api-client';
import { AuthService } from '../../../core/auth/auth';
import { forgottenAfterMs, LiveSession, saveDelayMs, SessionReloadedError } from './live-session';
import { logSet, startSession } from './session-changes';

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

describe('LiveSession', () => {
  let liveSession: LiveSession;
  let http: HttpTestingController;
  const currentUser = signal<{ id: string } | undefined>({ id: '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e01' });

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
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: { currentUser } }],
    });
    currentUser.set({ id: '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e01' });
    liveSession = TestBed.inject(LiveSession);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    // Real timers first: a failed check must not leave the next tests on fake ones.
    vi.useRealTimers();
    // Logged in, the account's settings may be asked for (the rest timer reads them): not what these tests check.
    http.match('/api/settings');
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

  it('discards nothing when the save it waited for met a 409: the reloaded version is shown first', async () => {
    await begin();
    logFirstSet();
    await vi.advanceTimersByTimeAsync(saveDelayMs);
    const save = http.expectOne((request) => request.method === 'PUT');

    const discarded = liveSession.discard();
    const other = { ...liveSession.session()!, version: 5 };
    save.flush({ status: 409, reason: 'STALE_VERSION', session: other }, { status: 409, statusText: 'Conflict' });
    await settle();
    http.expectOne('/api/sessions/in-progress').flush(other);

    expect(await discarded).toBe(false);
    http.expectNone((request) => request.method === 'DELETE');
    expect(liveSession.session()?.version).toBe(5);
    expect(liveSession.saveError()).toBe('reloaded');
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

  it('sends the whole session with the next change after a failed save, without trying again by itself', async () => {
    await begin();
    logFirstSet(0);
    await vi.advanceTimersByTimeAsync(saveDelayMs);
    http.expectOne((request) => request.method === 'PUT').error(new ProgressEvent('error'));
    await settle();
    expect(liveSession.saveState()).toBe('failed');
    expect(liveSession.saveError()).toBe('unreachable');

    // No retry timer: nothing is sent until the next change.
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    http.expectNone((request) => request.method === 'PUT');

    logFirstSet(1);
    await vi.advanceTimersByTimeAsync(saveDelayMs);
    const save = http.expectOne((request) => request.method === 'PUT');
    const body = save.request.body as SessionRequest;
    expect(body.version).toBe(1);
    // Both sets: the failed save's change too.
    expect(body.exercises[0].sets.every((set) => set.loggedAt)).toBe(true);
    save.flush(stored(liveSession.session()?.id ?? '', body, 2));
    await settle();
    expect(liveSession.saveState()).toBe('saved');
    expect(liveSession.saveError()).toBeNull();
  });

  it('loads the session again from the API after a 409, dropping the change it refused', async () => {
    await begin();
    logFirstSet();
    await vi.advanceTimersByTimeAsync(saveDelayMs);
    const save = http.expectOne((request) => request.method === 'PUT');
    const other = { ...stored(liveSession.session()!.id, save.request.body as SessionRequest, 5) };
    other.exercises = other.exercises.map((exercise) => ({
      ...exercise,
      sets: exercise.sets.map((set) => ({ ...set, loggedAt: null })),
    }));
    save.flush({ status: 409, reason: 'STALE_VERSION', session: other }, { status: 409, statusText: 'Conflict' });
    await settle();
    // The routine's start data is the one already shown.
    http.expectOne('/api/sessions/in-progress').flush(other);
    await settle();

    expect(liveSession.session()).toEqual(other);
    expect(liveSession.saveState()).toBe('saved');
    expect(liveSession.saveError()).toBe('reloaded');
    await vi.advanceTimersByTimeAsync(saveDelayMs);
    http.expectNone((request) => request.method === 'PUT');

    // Changes go on from the reloaded version.
    logFirstSet();
    await vi.advanceTimersByTimeAsync(saveDelayMs);
    const next = http.expectOne((request) => request.method === 'PUT');
    expect((next.request.body as SessionRequest).version).toBe(5);
    next.flush(stored(other.id, next.request.body as SessionRequest, 6));
    await settle();
    expect(liveSession.saveError()).toBeNull();
  });

  it('holds no session after a 404, once the API has none in progress', async () => {
    await begin();
    logFirstSet();
    await vi.advanceTimersByTimeAsync(saveDelayMs);
    http.expectOne((request) => request.method === 'PUT').flush(null, { status: 404, statusText: 'Not Found' });
    await settle();
    http.expectOne('/api/sessions/in-progress').flush(null, { status: 204, statusText: 'No Content' });
    await settle();

    expect(liveSession.session()).toBeNull();
    expect(liveSession.saveError()).toBe('reloaded');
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

  it('starts from the API: the targets and previous numbers are the start data it answers', async () => {
    const started = liveSession.begin(pushDay.routineId);
    http.expectOne(`/api/sessions/start/${pushDay.routineId}`).flush(pushDay);
    await settle();
    const save = http.expectOne((request) => request.method === 'PUT');
    const body = save.request.body as SessionRequest;
    save.flush(stored(save.request.url.split('/').pop() ?? '', body, 1));

    expect(await started).toBe(true);
    expect(body.exercises).toEqual([
      expect.objectContaining({ routineEntryId: pushDay.entries[0].routineEntryId, targetWeight: 40, targetReps: 10 }),
    ]);
    expect(body.exercises[0].sets).toEqual([
      expect.objectContaining({ weight: 40, reps: 10 }),
      expect.objectContaining({ weight: 40, reps: 10 }),
    ]);
    expect(liveSession.entries().get(pushDay.entries[0].routineEntryId)).toEqual(pushDay.entries[0]);
  });

  it("starts nothing when the start data can't be had", async () => {
    const started = liveSession.begin(pushDay.routineId);
    http.expectOne(`/api/sessions/start/${pushDay.routineId}`).error(new ProgressEvent('error'));

    await expect(started).rejects.toBeDefined();
    http.expectNone((request) => request.method === 'PUT');
    expect(liveSession.session()).toBeNull();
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

    it('keeps the session in progress when finishing fails, and sends nothing by itself', async () => {
      await begin();

      const finished = liveSession.finish('2026-11-28T18:00:00.000Z');
      await settle();
      http
        .expectOne((request) => request.method === 'PUT')
        .flush(null, { status: 500, statusText: 'Internal Server Error' });

      await expect(finished).rejects.toBeDefined();
      expect(liveSession.session()?.finishedAt).toBeNull();
      // Nothing was left unsaved: the session as the API holds it is the one shown.
      expect(liveSession.saveState()).toBe('saved');
      await vi.advanceTimersByTimeAsync(5 * 60_000);
      http.expectNone((request) => request.method === 'PUT');
    });

    it('keeps a change not sent yet as failed when finishing fails, sent by "Try again"', async () => {
      await begin();
      logFirstSet();

      const finished = liveSession.finish('2026-11-28T18:00:00.000Z');
      await settle();
      http.expectOne((request) => request.method === 'PUT').error(new ProgressEvent('error'));

      await expect(finished).rejects.toBeDefined();
      expect(liveSession.saveState()).toBe('failed');
      expect(liveSession.saveError()).toBe('unreachable');

      liveSession.saveNow();
      const retry = http.expectOne((request) => request.method === 'PUT');
      const body = retry.request.body as SessionRequest;
      expect(body.finishedAt).toBeNull();
      expect(body.exercises[0].sets[0].loggedAt).not.toBeNull();
      retry.flush(stored(liveSession.session()!.id, body, 2));
      await settle();
      expect(liveSession.saveState()).toBe('saved');
    });

    it('loads the session again when finishing meets a 409, and stays in progress', async () => {
      await begin();
      const session = liveSession.session()!;

      const finished = liveSession.finish('2026-11-28T18:00:00.000Z');
      await settle();
      const other = { ...session, version: 3 };
      http
        .expectOne((request) => request.method === 'PUT')
        .flush({ status: 409, reason: 'STALE_VERSION', session: other }, { status: 409, statusText: 'Conflict' });
      await settle();
      http.expectOne('/api/sessions/in-progress').flush(other);

      await expect(finished).rejects.toBeInstanceOf(SessionReloadedError);
      expect(liveSession.session()?.version).toBe(3);
      expect(liveSession.session()?.finishedAt).toBeNull();
      expect(liveSession.saveError()).toBe('reloaded');
    });

    it('finishes nothing when the save it waited for met a 409: the reloaded version is shown first', async () => {
      await begin();
      logFirstSet();
      await vi.advanceTimersByTimeAsync(saveDelayMs);
      const save = http.expectOne((request) => request.method === 'PUT');

      const finished = liveSession.finish('2026-11-28T18:00:00.000Z');
      const other = { ...liveSession.session()!, version: 5 };
      save.flush({ status: 409, reason: 'STALE_VERSION', session: other }, { status: 409, statusText: 'Conflict' });
      await settle();
      http.expectOne('/api/sessions/in-progress').flush(other);

      await expect(finished).rejects.toBeInstanceOf(SessionReloadedError);
      http.expectNone((request) => request.method === 'PUT');
      expect(liveSession.session()?.version).toBe(5);
      expect(liveSession.saveError()).toBe('reloaded');
    });

    it('sends no other save while finishing, even when the page is hidden', async () => {
      await begin();
      logFirstSet(0);
      await vi.advanceTimersByTimeAsync(saveDelayMs);
      const first = http.expectOne((request) => request.method === 'PUT');
      // A change waits behind the save on its way.
      logFirstSet(1);

      const finished = liveSession.finish('2026-11-28T18:00:00.000Z');
      first.flush(stored(liveSession.session()!.id, first.request.body as SessionRequest, 2));
      await settle();
      const finish = http.expectOne((request) => request.method === 'PUT');
      const body = finish.request.body as SessionRequest;
      expect(body.version).toBe(2);
      expect(body.exercises[0].sets[1].loggedAt).not.toBeNull();

      const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(saveDelayMs);
      http.expectNone((request) => request.method === 'PUT');
      visibility.mockRestore();

      finish.flush(stored(liveSession.session()!.id, body, 3));
      await finished;
      expect(liveSession.session()).toBeNull();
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

  it('asks for the session in progress once when two pages load it at the same time', async () => {
    const first = liveSession.load();
    const second = liveSession.load();
    http.expectOne('/api/sessions/in-progress').flush(null, { status: 204, statusText: 'No Content' });

    expect(await first).toBeNull();
    expect(await second).toBeNull();
    // Once per page load.
    expect(await liveSession.load()).toBeNull();
    http.expectNone('/api/sessions/in-progress');
  });

  it('asks for the session in progress again after it failed', async () => {
    const failed = liveSession.load();
    http.expectOne('/api/sessions/in-progress').error(new ProgressEvent('error'));
    await expect(failed).rejects.toBeDefined();

    const loaded = liveSession.load();
    http.expectOne('/api/sessions/in-progress').flush(null, { status: 204, statusText: 'No Content' });
    expect(await loaded).toBeNull();
  });

  it("drops the previous user's session answered after another user logged in, and asks again", async () => {
    // The first user is known before the switch.
    TestBed.tick();
    const loading = liveSession.load();
    const request = http.expectOne('/api/sessions/in-progress');

    currentUser.set({ id: '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e02' });
    TestBed.tick();
    request.flush(startSession(pushDay, '2026-11-28T17:00:00.000Z', 'Europe/Warsaw', { planEntryId: null }));
    await settle();
    http.expectOne(`/api/sessions/start/${pushDay.routineId}`).flush(pushDay);
    await loading;

    expect(liveSession.session()).toBeNull();
    const reloading = liveSession.load();
    http.expectOne('/api/sessions/in-progress').flush(null, { status: 204, statusText: 'No Content' });
    expect(await reloading).toBeNull();
  });

  it("forgets the previous user's session when another user logs in, sending nothing of it", async () => {
    await begin();
    // The first user is known before the switch.
    TestBed.tick();
    logFirstSet();

    currentUser.set({ id: '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e02' });
    TestBed.tick();

    expect(liveSession.session()).toBeNull();
    await vi.advanceTimersByTimeAsync(saveDelayMs);
    http.expectNone((request) => request.method === 'PUT');
  });
});
