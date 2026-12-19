import { HttpStatusCode } from '@angular/common/http';
import { computed, DOCUMENT, effect, inject, Injectable, signal, untracked } from '@angular/core';
import type {
  ExercisePrefillResponse,
  ExerciseResponse,
  ProgressionMark,
  SessionResponse,
  SessionStartEntryResponse,
  SessionStartResponse,
} from '@workouterr/api-client';
import { isStatus, requestErrorKind, type RequestErrorKind } from '../../../core/api/request-error';
import { AuthService, userSwitchDetector } from '../../../core/auth/auth';
import { RestTimer } from './rest-timer';
import { ScreenWakeLock } from './screen-wake-lock';
import { SessionApi, sessionConflict } from './session-api';
import {
  addExtraExercise,
  lastLoggedAt,
  changeMark,
  chosenMarksOf,
  preSelectMarks,
  startSession,
  swapExercise,
  toSessionRequest,
} from './session-changes';

// How long the screen waits after a change before saving, so a run of + taps is one save, not one each.
export const saveDelayMs = 1500;

// A session whose last logged set is older than this when the app opens was most likely forgotten (project scope,
// Session tracking → Forgotten session).
export const forgottenAfterMs = 3 * 60 * 60 * 1000;

// The sets an extra exercise starts with (the finish dialog's default for the routine too).
export const extraExerciseSets = 3;

// What the screen says about saving. `saving`: a change waits for its save or the save is on its way. `failed`: the
// last save didn't get through; the next change, or "Try again", sends the whole session.
export type SaveState = 'saved' | 'saving' | 'failed';

// Why the last save didn't get through (the page's usual request error), or `reloaded`: another device changed or
// discarded the session (a 409 or a 404), so the session was loaded again from the API. Null once a save gets through.
export type SaveError = RequestErrorKind | 'reloaded';

// Why `finish` or `discard` refused: another device changed or discarded the session (a 409 or a 404, met by that
// request or by the save it waited for), so it was loaded again from the API for the user to look at first.
export class SessionReloadedError extends Error {
  constructor() {
    super('The session changed on another device and was loaded again.');
    this.name = 'SessionReloadedError';
  }
}

// The session in progress and what its screen needs to show it (each entry's previous numbers, sets and rest), held in
// memory for the whole app so the start page and the session screen share it (project scope, Non-functional
// requirements → Online only). It is loaded from the API when a page needs it, once per page load. Every change goes
// through `change`, which saves the whole session with the idempotent PUT once changes stop for `saveDelayMs`, one save
// at a time, and at once when the page is hidden (the iPad locked, another app opened). A failed save is not tried
// again by itself: the next change or "Try again" (`saveNow`) sends the whole session. A 409 or a 404 (another device
// changed or discarded it) loads the session again from the API. While a session is in progress the screen is kept on,
// and the rest timer belongs to it only.
@Injectable({ providedIn: 'root' })
export class LiveSession {
  private readonly api = inject(SessionApi);
  private readonly auth = inject(AuthService);
  private readonly document = inject(DOCUMENT);
  private readonly restTimer = inject(RestTimer);
  private readonly wakeLock = inject(ScreenWakeLock);

  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  // The save on its way, settled (never rejected) once it is answered: true when it met a 409 or a 404 and the session
  // was loaded again.
  private saveInFlight: Promise<boolean> | null = null;
  // While the finish's PUT is on its way no other save is sent: it would be based on the same version.
  private finishing = false;
  // A change the API hasn't taken yet.
  private unsaved = false;
  // The request for the session in progress, shared by every caller: made once per page load, and again after it failed
  // or another user logged in.
  private inProgressRequest: Promise<void> | null = null;
  // Whether this page load has already asked about a forgotten session.
  private askedAboutForgotten = false;
  // Says when another user logged in: the previous one's session is forgotten.
  private readonly isAnotherUser = userSwitchDetector();

  readonly session = signal<SessionResponse | null>(null);
  readonly start = signal<SessionStartResponse | null>(null);
  readonly saveState = signal<SaveState>('saved');
  readonly saveError = signal<SaveError | null>(null);
  // The routine's start data by entry ID: each entry's previous numbers, sets, rest time and metrics.
  readonly entries = computed(
    () =>
      new Map<string, SessionStartEntryResponse>(
        (this.start()?.entries ?? []).map((entry) => [entry.routineEntryId, entry]),
      ),
  );
  // What each swapped or extra exercise started from (its previous numbers), by exercise ID.
  readonly prefills = signal<ReadonlyMap<string, ExercisePrefillResponse>>(new Map());
  // The session exercises whose mark the user chose; the others follow pre-select.
  readonly chosenMarks = signal<ReadonlySet<string>>(new Set());

  constructor() {
    effect(() => this.wakeLock.keepAwake(this.session() !== null));
    effect(() => {
      const userId = this.auth.currentUser()?.id;
      untracked(() => {
        if (this.isAnotherUser(userId)) {
          this.forget();
        }
      });
    });
    this.document.addEventListener('visibilitychange', () => {
      if (this.document.visibilityState === 'hidden') {
        this.saveNow();
      }
    });
  }

  // The session in progress (with its routine's start data and its swaps' and extras' prefills), asked for once per
  // page load; null when there is none. Rejects when the API can't answer (asked again on the next call).
  async load() {
    if (!this.inProgressRequest) {
      // Answered after another user logged in (`forget`), or after `begin` showed a session: the answer is dropped.
      const request: Promise<void> = this.fetchInProgress().then(
        ({ remote, start, prefills }) => {
          if (this.inProgressRequest === request) {
            this.show(remote, start, prefills);
          }
        },
        (error: unknown) => {
          if (this.inProgressRequest === request) {
            this.inProgressRequest = null;
          }
          throw error;
        },
      );
      this.inProgressRequest = request;
    }
    await this.inProgressRequest;
    return this.session();
  }

  // The last logged set's time when the session in progress looks forgotten (it is older than `forgottenAfterMs`),
  // given once per page load: the session screen then offers to finish it at that time. Null otherwise.
  forgottenSince(now = new Date()) {
    const lastLogged = this.lastLoggedIfForgotten(now);
    if (lastLogged === null || this.askedAboutForgotten) {
      return null;
    }
    this.askedAboutForgotten = true;
    return lastLogged;
  }

  // Whether the session screen will ask about a forgotten session (the start page opens it then).
  looksForgotten(now = new Date()) {
    return !this.askedAboutForgotten && this.lastLoggedIfForgotten(now) !== null;
  }

  // Starts a session of the routine from the API's start data and saves it at once, so the API holds it (and refuses a
  // second one) before the first set is logged. `planEntryId` is the active plan's entry it is done for (null outside a
  // plan), which moves the plan's rotation. False when another session is in progress (started on another device):
  // that one is loaded instead. Rejects, starting nothing, when the start data or the first save fails otherwise.
  async begin(routineId: string, planEntryId: string | null = null) {
    const start = await this.api.getStart(routineId);
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const entries = new Map(start.entries.map((entry) => [entry.routineEntryId, entry]));
    const started = startSession(start, new Date().toISOString(), timeZone, { planEntryId });
    const session = preSelectMarks(started, entries, new Set());
    try {
      const saved = await this.api.save(session.id, toSessionRequest(session));
      this.show(saved, start, new Map());
    } catch (error) {
      if (sessionConflict(error)?.reason !== 'ANOTHER_IN_PROGRESS') {
        throw error;
      }
      this.inProgressRequest = null;
      await this.load();
      return false;
    }
    this.inProgressRequest = Promise.resolve();
    return true;
  }

  // Discards the session in progress: the API deletes it, and a change not sent yet is dropped with it. A save on its
  // way is waited for first, so the delete names the version it left. False when the session changed on another device
  // since (a 409 to the delete, or to the save it waited for): that version is shown instead, for the user to look at
  // before discarding it. Rejects when the API can't answer.
  async discard() {
    clearTimeout(this.saveTimer);
    this.unsaved = false;
    if (await this.saveInFlight) {
      return false;
    }
    this.unsaved = false;
    const session = this.session();
    if (!session) {
      return true;
    }
    try {
      await this.api.discard(session.id, session.version);
    } catch (error) {
      const conflict = sessionConflict(error);
      if (!conflict) {
        throw error;
      }
      this.session.set(conflict.session);
      this.saveState.set('saved');
      return false;
    }
    this.show(null, null, new Map());
    return true;
  }

  // Finishes the session at `finishedAt` (an ISO time): the same save as any other, sent at once with a finish time,
  // after any save on its way. Sets not logged are ignored (project scope, Session tracking). Only a save that gets
  // through finishes it: otherwise it rejects and the session stays in progress. When another device changed or
  // discarded it (a 409 or a 404, to the finish or to the save it waited for), it is loaded again from the API and the
  // finish rejects with `SessionReloadedError`, so the user sees that version before finishing.
  async finish(finishedAt: string) {
    this.finishing = true;
    try {
      clearTimeout(this.saveTimer);
      if (await this.saveInFlight) {
        throw new SessionReloadedError();
      }
      // The save just answered may have set a timer for a change made meanwhile: the finish sends that change.
      clearTimeout(this.saveTimer);
      const session = this.session();
      if (!session) {
        return;
      }
      this.saveState.set('saving');
      try {
        await this.api.save(session.id, toSessionRequest({ ...session, finishedAt }));
      } catch (error) {
        if (isChangedOnAnotherDevice(error)) {
          await this.reload();
          throw new SessionReloadedError();
        }
        // Only a change not sent yet is left unsaved: the session as the API holds it is still in progress.
        if (this.unsaved) {
          this.markFailed(error);
        } else {
          this.saveState.set('saved');
          this.saveError.set(null);
        }
        throw error;
      }
      this.unsaved = false;
      this.show(null, null, new Map());
    } finally {
      this.finishing = false;
    }
  }

  // Swaps the exercise for another one, which starts from its own last time in any session (fetched first, so a failed
  // request changes nothing and rejects).
  async swap(sessionExerciseId: string, replacement: ExerciseResponse) {
    const prefill = await this.prefillOf(replacement.id);
    this.change((session) =>
      swapExercise(session, sessionExerciseId, {
        exerciseId: replacement.id,
        exerciseName: replacement.name,
        target: { weight: prefill.targetWeight, reps: prefill.targetReps, timeSeconds: prefill.targetTimeSeconds },
      }),
    );
  }

  // Adds an extra exercise at the end, from its own last time in any session, like a swap.
  async addExtra(exercise: ExerciseResponse) {
    const prefill = await this.prefillOf(exercise.id);
    this.change((session) =>
      addExtraExercise(
        session,
        {
          exerciseId: exercise.id,
          exerciseName: exercise.name,
          target: { weight: prefill.targetWeight, reps: prefill.targetReps, timeSeconds: prefill.targetTimeSeconds },
        },
        extraExerciseSets,
      ),
    );
  }

  // The user's mark: pre-select leaves it alone from now on.
  chooseMark(sessionExerciseId: string, mark: ProgressionMark) {
    this.chosenMarks.update((chosen) => new Set([...chosen, sessionExerciseId]));
    this.change((session) => changeMark(session, sessionExerciseId, mark));
  }

  // Applies a change to the session and saves it once changes stop.
  change(apply: (session: SessionResponse) => SessionResponse) {
    const session = this.session();
    if (!session) {
      return;
    }
    this.session.set(preSelectMarks(apply(session), this.entries(), this.chosenMarks()));
    this.unsaved = true;
    this.saveState.set('saving');
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => void this.save(), saveDelayMs);
  }

  // Sends a waiting change now: a failed save's "Try again", the page being hidden.
  saveNow() {
    if (this.unsaved) {
      clearTimeout(this.saveTimer);
      void this.save();
    }
  }

  // Sends the whole session as it is now, unless a save is on its way: that one sends the next when it is answered.
  // Nothing while finishing: the finish sends the whole session itself.
  private async save() {
    const session = this.session();
    // Never two at once, or the second would be based on a version the first is about to replace.
    if (this.finishing || this.saveInFlight || !this.unsaved || !session) {
      return;
    }
    this.saveInFlight = this.send(session);
    await this.saveInFlight;
    this.saveInFlight = null;
    // A change made meanwhile (its timer may have fired while this save was on its way) is saved after the usual wait,
    // or at once while the page is hidden: a hidden tab may be suspended before the wait ends.
    if (this.unsaved && this.saveState() === 'saving') {
      clearTimeout(this.saveTimer);
      if (this.document.visibilityState === 'hidden') {
        void this.save();
      } else {
        this.saveTimer = setTimeout(() => void this.save(), saveDelayMs);
      }
    }
  }

  // Whether the save met a 409 or a 404, and the session was loaded again.
  private async send(session: SessionResponse) {
    this.unsaved = false;
    this.saveState.set('saving');
    try {
      const saved = await this.api.save(session.id, toSessionRequest(session));
      // Changes made while the save was on its way stay: only the new version comes from the answer.
      this.session.update((current) => (current?.id === saved.id ? { ...current, version: saved.version } : current));
      this.saveState.set(this.unsaved ? 'saving' : 'saved');
      this.saveError.set(null);
      return false;
    } catch (error) {
      if (isChangedOnAnotherDevice(error)) {
        await this.reload();
        return true;
      }
      this.unsaved = true;
      this.markFailed(error);
      return false;
    }
  }

  // Another device changed or discarded the session: it is shown as the API holds it now (none, once discarded or
  // finished there), and changes made here since the last save are dropped. When the API can't be asked, the save
  // counts as failed: trying again meets the conflict again, and reloads. A change made while the reload is on its way
  // is dropped too: it was made on the version the API refused, and `reloaded` says so.
  private async reload() {
    clearTimeout(this.saveTimer);
    try {
      const { remote, start, prefills } = await this.fetchInProgress();
      this.unsaved = false;
      this.show(remote, start, prefills);
      this.saveError.set('reloaded');
    } catch (error) {
      this.unsaved = true;
      this.markFailed(error);
    }
  }

  private markFailed(error: unknown) {
    this.saveState.set('failed');
    this.saveError.set(requestErrorKind(error));
  }

  // The session in progress as the API holds it (null when there is none), with what it started from.
  private async fetchInProgress() {
    const remote = await this.api.getInProgress();
    const [start, prefills] = await this.startedFrom(remote);
    return { remote, start, prefills };
  }

  // Shows a session (or none) as the API holds it, with its routine's start data and its swaps' and extras' prefills.
  // Marks that differ from pre-select were chosen by the user (a reload keeps only the marks).
  private show(
    session: SessionResponse | null,
    start: SessionStartResponse | null,
    prefills: ReadonlyMap<string, ExercisePrefillResponse>,
  ) {
    this.start.set(start);
    this.prefills.set(prefills);
    this.chosenMarks.set(session ? chosenMarksOf(session, this.entries()) : new Set());
    this.session.set(session);
    this.saveState.set('saved');
    this.saveError.set(null);
    this.restTimer.keepOnlyFor(session?.id ?? null);
  }

  private lastLoggedIfForgotten(now: Date) {
    const session = this.session();
    const lastLogged = session ? lastLoggedAt(session) : null;
    return lastLogged !== null && now.getTime() - Date.parse(lastLogged) > forgottenAfterMs ? lastLogged : null;
  }

  // What a session the API holds started from: its routine's start data (kept when it is the routine already shown)
  // and its swaps' and extras' prefills.
  private async startedFrom(
    session: SessionResponse | null,
  ): Promise<[SessionStartResponse | null, ReadonlyMap<string, ExercisePrefillResponse>]> {
    if (!session) {
      return [null, new Map()];
    }
    const shown = this.start();
    return Promise.all([
      shown?.routineId === session.routineId ? shown : this.api.getStart(session.routineId),
      this.loadPrefills(session),
    ]);
  }

  // Another user logged in: nothing of this session stays in memory.
  private forget() {
    clearTimeout(this.saveTimer);
    this.unsaved = false;
    this.inProgressRequest = null;
    this.askedAboutForgotten = false;
    this.show(null, null, new Map());
  }

  private async loadPrefills(session: SessionResponse) {
    const exerciseIds = [
      ...new Set(
        session.exercises.filter((exercise) => exercise.kind !== 'ROUTINE').map((exercise) => exercise.exerciseId),
      ),
    ];
    const prefills = await Promise.all(exerciseIds.map((exerciseId) => this.api.getPrefill(exerciseId)));
    return new Map(prefills.map((prefill) => [prefill.exerciseId, prefill]));
  }

  // What a swapped or extra exercise starts from: asked for once per exercise and session.
  private async prefillOf(exerciseId: string) {
    const prefill = this.prefills().get(exerciseId) ?? (await this.api.getPrefill(exerciseId));
    this.prefills.update((prefills) => new Map([...prefills, [exerciseId, prefill]]));
    return prefill;
  }
}

// Whether a save met another device's change: a 409 (it saved a newer version) or a 404 (it discarded the session).
function isChangedOnAnotherDevice(error: unknown) {
  return isStatus(error, HttpStatusCode.Conflict) || isStatus(error, HttpStatusCode.NotFound);
}
