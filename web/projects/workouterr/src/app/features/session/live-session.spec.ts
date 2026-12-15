import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type {
  ExercisePrefillResponse,
  ExerciseResponse,
  SessionRequest,
  SessionResponse,
  SessionStartResponse,
} from '@workouterr/api-client';
import { forgottenAfterMs, LiveSession, saveDelayMs } from './live-session';
import { logSet } from './session-changes';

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
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    liveSession = TestBed.inject(LiveSession);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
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
    http.expectOne((request) => request.method === 'PUT').error(new ProgressEvent('error'));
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
      http.expectOne((request) => request.method === 'PUT').error(new ProgressEvent('error'));

      await expect(finished).rejects.toBeDefined();
      expect(liveSession.session()?.finishedAt).toBeNull();
      expect(liveSession.saveState()).toBe('failed');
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
