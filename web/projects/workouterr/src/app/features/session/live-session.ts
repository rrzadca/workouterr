import { HttpErrorResponse, HttpStatusCode } from '@angular/common/http';
import { computed, DOCUMENT, effect, inject, Injectable, signal } from '@angular/core';
import type {
  ExercisePrefillResponse,
  ExerciseResponse,
  ProgressionMark,
  SessionResponse,
  SessionStartEntryResponse,
  SessionStartResponse,
} from '@workouterr/api-client';
import { RestTimer } from './rest-timer';
import { ScreenWakeLock } from './screen-wake-lock';
import { SessionApi, sessionConflict } from './session-api';
import {
  addExtraExercise,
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
// last save didn't arrive (no connection, a server error); the next change, or "Try again", sends it again. `conflict`
// and `discarded`: another device saved or discarded the session since (a 409 or a 404), and saving stops until the
// page is loaded again (the dialogs that resolve them come with sync, plan task 47).
export type SaveState = 'saved' | 'saving' | 'failed' | 'conflict' | 'discarded';

// The session in progress on this device and what its screen needs to show it (each entry's previous numbers, sets and
// rest), kept for the whole app so the start page and the session screen share it. Every change goes through
// `change`, which saves the whole session with the idempotent PUT once changes stop for `saveDelayMs`, one save at a
// time, and at once when the page is hidden (the iPad locked, another app opened). While a session is in progress the
// screen is kept on, and the rest timer belongs to it only.
@Injectable({ providedIn: 'root' })
export class LiveSession {
  private readonly api = inject(SessionApi);
  private readonly document = inject(DOCUMENT);
  private readonly restTimer = inject(RestTimer);
  private readonly wakeLock = inject(ScreenWakeLock);

  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  // The save on its way, settled (never rejected) once it is answered.
  private saveInFlight: Promise<void> | null = null;
  // A change the API hasn't been sent yet.
  private unsaved = false;
  // Whether the session in progress has been asked for since the page loaded.
  private loaded = false;
  // Whether this page load has already asked about a forgotten session.
  private askedAboutForgotten = false;

  readonly session = signal<SessionResponse | null>(null);
  readonly start = signal<SessionStartResponse | null>(null);
  readonly saveState = signal<SaveState>('saved');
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
    this.document.addEventListener('visibilitychange', () => {
      if (this.document.visibilityState === 'hidden') {
        this.saveNow();
      }
    });
  }

  // The session in progress (with its routine's start data), asked for once per page load; null when there is none.
  // Rejects when the API can't answer.
  async load() {
    if (!this.loaded) {
      const session = await this.api.getInProgress();
      const [start, prefills] = session
        ? await Promise.all([this.api.getStart(session.routineId), this.loadPrefills(session)])
        : [null, new Map<string, ExercisePrefillResponse>()];
      this.show(session, start, prefills);
      this.loaded = true;
    }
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

  // Starts a session of the routine and saves it at once, so the API holds it (and refuses a second one) before the
  // first set is logged. `planEntryId` is the active plan's entry it is done for (null outside a plan), which moves the
  // plan's rotation. False when another session is in progress (started on another device): that one is loaded
  // instead. Rejects when the API can't answer, as for any other failed request.
  async begin(routineId: string, planEntryId: string | null = null) {
    const start = await this.api.getStart(routineId);
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const entries = new Map(start.entries.map((entry) => [entry.routineEntryId, entry]));
    const started = startSession(start, new Date().toISOString(), timeZone, undefined, planEntryId);
    const session = preSelectMarks(started, entries, new Set());
    try {
      const saved = await this.api.save(session.id, toSessionRequest(session));
      this.show(saved, start, new Map());
      this.loaded = true;
      return true;
    } catch (error) {
      if (sessionConflict(error)?.reason !== 'ANOTHER_IN_PROGRESS') {
        throw error;
      }
      this.loaded = false;
      await this.load();
      return false;
    }
  }

  // Discards the session in progress: the API deletes it, and a change not sent yet is dropped with it. A save on its
  // way is waited for first, so the delete names the version it left. False when the session changed on another device
  // since (a 409): that version is shown instead, for the user to look at before discarding it. Rejects when the API
  // can't answer.
  async discard() {
    clearTimeout(this.saveTimer);
    this.unsaved = false;
    await this.saveInFlight;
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
  // after any save on its way. Sets not logged are ignored (project scope, Session tracking). Once the API holds it
  // finished, the session is gone from this device. Rejects when the save fails, the session staying in progress.
  async finish(finishedAt: string) {
    clearTimeout(this.saveTimer);
    await this.saveInFlight;
    const session = this.session();
    if (!session) {
      return;
    }
    this.saveState.set('saving');
    try {
      await this.api.save(session.id, toSessionRequest({ ...session, finishedAt }));
    } catch (error) {
      this.unsaved = true;
      this.saveState.set(failedSaveState(error));
      throw error;
    }
    this.unsaved = false;
    this.show(null, null, new Map());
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

  // Applies a change to the session and saves it once changes stop. Ignored once saving has stopped (a conflict, a
  // session discarded elsewhere): the screen says so instead.
  change(apply: (session: SessionResponse) => SessionResponse) {
    const session = this.session();
    if (!session || this.saveState() === 'conflict' || this.saveState() === 'discarded') {
      return;
    }
    this.session.set(preSelectMarks(apply(session), this.entries(), this.chosenMarks()));
    this.unsaved = true;
    this.saveState.set('saving');
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => void this.save(), saveDelayMs);
  }

  // Sends a waiting change now: a failed save's "Try again", or the page being hidden.
  saveNow() {
    if (this.unsaved && this.saveState() !== 'conflict' && this.saveState() !== 'discarded') {
      clearTimeout(this.saveTimer);
      void this.save();
    }
  }

  private async save() {
    const session = this.session();
    // A save on its way sends the next one when it is answered: never two at once, or the second would be based on
    // a version the first is about to replace.
    if (this.saveInFlight || !this.unsaved || !session) {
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
    this.restTimer.keepOnlyFor(session?.id ?? null);
  }

  private lastLoggedIfForgotten(now: Date) {
    const times = (this.session()?.exercises ?? [])
      .flatMap((exercise) => exercise.sets)
      .flatMap((set) => (set.loggedAt ? [Date.parse(set.loggedAt)] : []));
    if (times.length === 0) {
      return null;
    }
    const lastLogged = Math.max(...times);
    return now.getTime() - lastLogged > forgottenAfterMs ? new Date(lastLogged).toISOString() : null;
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

  private async prefillOf(exerciseId: string) {
    const prefill = this.prefills().get(exerciseId) ?? (await this.api.getPrefill(exerciseId));
    this.prefills.update((prefills) => new Map([...prefills, [exerciseId, prefill]]));
    return prefill;
  }

  private async send(session: SessionResponse) {
    this.unsaved = false;
    this.saveState.set('saving');
    try {
      const saved = await this.api.save(session.id, toSessionRequest(session));
      // Changes made while the save was on its way stay: only the new version comes from the answer.
      this.session.update((current) => (current?.id === saved.id ? { ...current, version: saved.version } : current));
      this.saveState.set(this.unsaved ? 'saving' : 'saved');
    } catch (error) {
      this.unsaved = true;
      this.saveState.set(failedSaveState(error));
    }
  }
}

function failedSaveState(error: unknown): SaveState {
  if (sessionConflict(error)) {
    return 'conflict';
  }
  if (error instanceof HttpErrorResponse && error.status === HttpStatusCode.NotFound) {
    return 'discarded';
  }
  return 'failed';
}
