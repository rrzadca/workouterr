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
import { isStatus, isUnreachable } from '../../../core/api/request-error';
import { AuthService, userSwitchDetector } from '../../../core/auth/auth';
import { Connectivity } from '../../../core/offline/connectivity';
import { OfflineStore } from '../../../core/offline/offline-store';
import { RestTimer } from './rest-timer';
import { ScreenWakeLock } from './screen-wake-lock';
import { SessionApi, sessionConflict } from './session-api';
import {
  addExtraExercise,
  asNewSession,
  lastLoggedAt,
  changeMark,
  chosenMarksOf,
  preSelectMarks,
  startSession,
  swapExercise,
  toSessionRequest,
} from './session-changes';
import type { SessionConflictChoice, SessionConflictKind } from '../session-conflict-dialog/session-conflict-dialog';
import { SessionConflictPrompt } from './session-conflict-prompt';
import { SessionPreload } from './session-preload';

// How long the screen waits after a change before saving, so a run of + taps is one save, not one each.
export const saveDelayMs = 1500;

// A session whose last logged set is older than this when the app opens was most likely forgotten (project scope,
// Session tracking → Forgotten session).
export const forgottenAfterMs = 3 * 60 * 60 * 1000;

// How long sync waits before trying again what couldn't be sent (no connection, a server error), by attempt: sooner
// at first, then once a minute for as long as something waits. A save that gets through starts the count again.
const retryDelaysMs = [5_000, 15_000, 30_000, 60_000];

export function retryDelayMs(attempt: number) {
  return retryDelaysMs[Math.min(attempt, retryDelaysMs.length - 1)];
}

// The sets an extra exercise starts with (the finish dialog's default for the routine too).
export const extraExerciseSets = 3;

// What the screen says about saving. `saving`: a change waits for its save or the save is on its way. `offline`: the
// API couldn't be reached, or the login ended; the session is kept on this device and sent when the connection is back
// (or after the next login), with retries meanwhile. `failed`: the last save got an error from the server; it is tried
// again like an offline one, and at once on "Try again". `conflict` and `discarded`: another device saved or discarded
// the session since (a 409 or a 404): saving stops while the conflict dialog asks which version to keep.
export type SaveState = 'saved' | 'saving' | 'offline' | 'failed' | 'conflict' | 'discarded';

// The session in progress on this device and what its screen needs to show it (each entry's previous numbers, sets and
// rest), kept for the whole app so the start page and the session screen share it. Every change goes through
// `change`, which saves the whole session with the idempotent PUT once changes stop for `saveDelayMs`, one save at a
// time, and at once when the page is hidden (the iPad locked, another app opened). While a session is in progress the
// screen is kept on, and the rest timer belongs to it only.
// Offline (project scope, Non-functional requirements → flaky connectivity): the session is kept in IndexedDB with
// every change, starts from the preload (`SessionPreload`) and can finish without the API; a finished session waits
// there to be sent. Sync: what waits is sent when the connection is back, after a login that ended, on the next load,
// with the next change, and on retries (`retryDelayMs`) in between. A conflict (a 409, or a 404 for a session discarded
// elsewhere) asks the user which version to keep (`SessionConflictPrompt`): logged sets are never dropped unasked.
@Injectable({ providedIn: 'root' })
export class LiveSession {
  private readonly api = inject(SessionApi);
  private readonly auth = inject(AuthService);
  private readonly connectivity = inject(Connectivity);
  private readonly preload = inject(SessionPreload);
  private readonly store = inject(OfflineStore);
  private readonly document = inject(DOCUMENT);
  private readonly restTimer = inject(RestTimer);
  private readonly wakeLock = inject(ScreenWakeLock);
  private readonly conflictPrompt = inject(SessionConflictPrompt);

  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  // The save on its way, settled (never rejected) once it is answered.
  private saveInFlight: Promise<void> | null = null;
  // A change the API hasn't been sent yet.
  private unsaved = false;
  // Whether the session in progress has been asked for since the page loaded.
  private loaded = false;
  // Whether this page load has already asked about a forgotten session.
  private askedAboutForgotten = false;
  // The finished sessions being sent, so two calls never send them at once.
  private sendingFinished: Promise<void> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  // Retries since the API last took a save.
  private retryAttempt = 0;
  // Says when another user logged in: the previous one's session is forgotten.
  private readonly isAnotherUser = userSwitchDetector();
  // Whether the login had ended when the effect last ran: logging in again sends what waits.
  private loginWasExpired = false;
  // The conflicts being asked about and resolved, in turn: each answer changes the session the next is about.
  private conflictResolution: Promise<void> | null = null;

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
    // One effect, so the order is fixed: another user's login first forgets the previous one's session and finished
    // sessions (their stored data is deleted already), and only then is what waits sent, back online or logged in
    // again (the login reached the API, even if the last save didn't). An ended login stops the retries until the next
    // one.
    effect(() => {
      const userId = this.auth.currentUser()?.id;
      const online = this.connectivity.online();
      const loginExpired = this.auth.loginExpired();
      untracked(() => {
        this.preload.followUser(userId);
        if (this.isAnotherUser(userId)) {
          this.forget();
        }
        const loggedInAgain = this.loginWasExpired && !loginExpired;
        this.loginWasExpired = loginExpired;
        if (loginExpired) {
          this.cancelRetry();
        } else if (online || loggedInAgain) {
          this.sync();
        }
      });
    });
    this.document.addEventListener('visibilitychange', () => {
      if (this.document.visibilityState === 'hidden') {
        this.saveNow();
      }
    });
  }

  // The session in progress (with its routine's start data), asked for once per page load; null when there is none.
  // The copy on this device wins while it has a change the API hasn't stored (it is sent now); otherwise the API's
  // (another device may have changed it), or the copy when the API can't be reached. Rejects when the API answers with
  // an error.
  async load() {
    if (!this.loaded) {
      const userId = this.auth.currentUser()?.id;
      const [stored] = await Promise.all([
        userId ? this.store.readLiveSession(userId) : null,
        this.preload.load({ fresh: false }),
      ]);
      let session = stored?.session ?? null;
      let start = stored?.start ?? null;
      let prefills = new Map((stored?.prefills ?? []).map((prefill) => [prefill.exerciseId, prefill]));
      if (!stored?.unsaved) {
        try {
          const remote = await this.api.getInProgress();
          this.connectivity.markReachable();
          if (remote?.id !== session?.id) {
            [start, prefills] = remote
              ? await Promise.all([this.startOf(remote.routineId), this.loadPrefills(remote)])
              : [null, new Map<string, ExercisePrefillResponse>()];
          }
          session = remote;
        } catch (error) {
          if (!isUnreachable(error)) {
            throw error;
          }
          this.connectivity.markUnreachable();
        }
      }
      this.show(session, start, prefills);
      this.loaded = true;
      if (stored?.unsaved) {
        this.unsaved = true;
        this.saveState.set('saving');
        void this.saveAndResolve();
      } else {
        this.persist();
      }
      void this.sendFinished();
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

  // Starts a session of the routine from the preload and saves it at once, so the API holds it (and refuses a second
  // one) before the first set is logged. `planEntryId` is the active plan's entry it is done for (null outside a plan),
  // which moves the plan's rotation. Without a connection it starts on this device, and is saved once the connection
  // is back. False when another session is in progress (started on another device): that one is loaded instead.
  // Rejects when the API answers with another error, or when the routine isn't preloaded and can't be asked for.
  async begin(routineId: string, planEntryId: string | null = null) {
    const start = await this.startOf(routineId);
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const entries = new Map(start.entries.map((entry) => [entry.routineEntryId, entry]));
    const started = startSession(start, new Date().toISOString(), timeZone, { planEntryId });
    const session = preSelectMarks(started, entries, new Set());
    try {
      const saved = await this.api.save(session.id, toSessionRequest(session));
      this.markSent();
      this.show(saved, start, new Map());
    } catch (error) {
      if (isUnreachable(error)) {
        this.connectivity.markUnreachable();
        this.show(session, start, new Map());
        this.unsaved = true;
        this.saveState.set('offline');
        this.scheduleRetry();
      } else if (sessionConflict(error)?.reason === 'ANOTHER_IN_PROGRESS') {
        this.loaded = false;
        await this.load();
        return false;
      } else {
        throw error;
      }
    }
    this.loaded = true;
    this.persist();
    return true;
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
    // Version 0 was never stored (started offline): there is nothing to delete but this device's copy.
    try {
      if (session.version > 0) {
        await this.api.discard(session.id, session.version);
      }
    } catch (error) {
      const conflict = sessionConflict(error);
      if (!conflict) {
        throw error;
      }
      this.session.set(conflict.session);
      this.saveState.set('saved');
      this.persist();
      return false;
    }
    this.show(null, null, new Map());
    this.persist();
    return true;
  }

  // Finishes the session at `finishedAt` (an ISO time): the same save as any other, sent at once with a finish time,
  // after any save on its way. Sets not logged are ignored (project scope, Session tracking). Once finished, the session
  // is no longer in progress on this device; the next one starts from it (`SessionPreload`). Without a connection, or
  // when the login has ended, it finishes on this device and is sent once the connection is back or after the next
  // login: `'offline'` then, `'saved'` when the API holds it. Rejects when the API answers with another error, or while
  // a conflict waits for its answer (nothing is sent then), the session staying in progress: a conflict on the finishing
  // save asks which version to keep, and the kept one is finished again.
  async finish(finishedAt: string): Promise<'saved' | 'offline' | undefined> {
    clearTimeout(this.saveTimer);
    await this.saveInFlight;
    const session = this.session();
    if (!session) {
      return undefined;
    }
    if (this.savingStopped()) {
      throw new Error('The session has a conflict to resolve first.');
    }
    const finished = { ...session, finishedAt };
    // Kept as unsent until the API takes it: a 401 then finds this device's data (`AuthService.loginEnded`), and the
    // login form opens over the page instead of the login page.
    this.unsaved = true;
    this.persist();
    this.saveState.set('saving');
    let sent = true;
    try {
      const saved = await this.api.save(session.id, toSessionRequest(finished));
      this.markSent();
      finished.version = saved.version;
    } catch (error) {
      const conflict = conflictOf(error);
      const failure = conflict ? null : this.failureOf(error);
      if (conflict || failure === 'failed') {
        this.saveState.set(failedSaveState(error));
        if (conflict) {
          void this.resolveConflict(error);
        } else {
          this.scheduleRetry();
        }
        throw error;
      }
      sent = false;
      if (failure === 'unreachable') {
        this.scheduleRetry();
      }
    }
    await this.preload.addFinished(finished, sent);
    this.unsaved = false;
    this.show(null, null, new Map());
    this.persist();
    // The rotation and the prefill move with it.
    if (sent) {
      void this.preload.refresh();
    }
    return sent ? 'saved' : 'offline';
  }

  // Sends the sessions finished on this device while offline, oldest first, then refreshes the preload. Stops at the
  // first that can't reach the API (tried again later) or meets an ended login (after the next one). A conflict asks
  // which version to keep; one the API refuses otherwise stays on the device and is tried again later.
  sendFinished() {
    this.sendingFinished ??= this.sendEachFinished().finally(() => (this.sendingFinished = null));
    return this.sendingFinished;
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
    if (!session || this.savingStopped()) {
      return;
    }
    this.session.set(preSelectMarks(apply(session), this.entries(), this.chosenMarks()));
    this.unsaved = true;
    this.persist();
    this.saveState.set('saving');
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => void this.saveAndResolve(), saveDelayMs);
  }

  // Sends a waiting change now: a failed save's "Try again", the page being hidden, the connection coming back, a
  // retry.
  saveNow() {
    if (this.unsaved && !this.savingStopped()) {
      clearTimeout(this.saveTimer);
      void this.saveAndResolve();
    }
  }

  // Saving has stopped: a conflict (or a session discarded elsewhere) waits for the user's answer.
  private savingStopped() {
    return this.saveState() === 'conflict' || this.saveState() === 'discarded';
  }

  // Saves, then asks about a conflict the save got.
  private async saveAndResolve() {
    const conflictError = await this.save();
    if (conflictError) {
      void this.resolveConflict(conflictError);
    }
  }

  // Sends the waiting change; resolves with the error when the save got a conflict, for the caller to ask about once
  // this save is over (so the save that resolves it isn't taken for one still on its way).
  private async save(): Promise<unknown> {
    const session = this.session();
    // A save on its way sends the next one when it is answered: never two at once, or the second would be based on
    // a version the first is about to replace.
    if (this.saveInFlight || !this.unsaved || !session) {
      return null;
    }
    let conflictError: unknown = null;
    this.saveInFlight = this.send(session).then((error) => {
      conflictError = error;
    });
    await this.saveInFlight;
    this.saveInFlight = null;
    if (conflictError) {
      return conflictError;
    }
    // A change made meanwhile (its timer may have fired while this save was on its way) is saved after the usual wait,
    // or at once while the page is hidden: a hidden tab may be suspended before the wait ends.
    if (this.unsaved && this.saveState() === 'saving') {
      clearTimeout(this.saveTimer);
      if (this.document.visibilityState === 'hidden') {
        void this.saveAndResolve();
      } else {
        this.saveTimer = setTimeout(() => void this.saveAndResolve(), saveDelayMs);
      }
    }
    return null;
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
    const session = this.session();
    const lastLogged = session ? lastLoggedAt(session) : null;
    return lastLogged !== null && now.getTime() - Date.parse(lastLogged) > forgottenAfterMs ? lastLogged : null;
  }

  // Keeps the session as the screen holds it on this device (or forgets it, once none is in progress). Not waited for:
  // writes to one store run in order, so the last one stays.
  private persist() {
    const userId = this.auth.currentUser()?.id;
    const session = this.session();
    if (!userId) {
      return;
    }
    void (session
      ? this.store.writeLiveSession({
          userId,
          session,
          start: this.start(),
          prefills: [...this.prefills().values()],
          unsaved: this.unsaved,
        })
      : this.store.deleteLiveSession());
  }

  // The routine's start data: from the preload, so it needs no connection; from the API when the preload doesn't hold
  // the routine (archived since a session of it started on another device).
  private async startOf(routineId: string) {
    return this.preload.startOf(routineId) ?? (await this.api.getStart(routineId));
  }

  private async sendEachFinished() {
    let refreshNeeded = false;
    let retryNeeded = false;
    // Only the logged-in user's, whatever another user's login left in memory.
    const userId = this.auth.currentUser()?.id;
    for (const record of this.preload.unsent().filter((unsent) => unsent.userId === userId)) {
      const outcome = await this.sendOneFinished(record.session);
      refreshNeeded ||= outcome === 'sent';
      retryNeeded ||= outcome === 'failed' || outcome === 'unreachable';
      if (outcome === 'unreachable' || outcome === 'loginEnded') {
        break;
      }
    }
    if (retryNeeded) {
      this.scheduleRetry();
    }
    if (refreshNeeded) {
      await this.preload.refresh();
    }
  }

  // Sends one finished session, asking about each conflict until it is sent, dropped or can't be sent now. `sent`
  // also when the user took the other device's version: the preload is asked for again either way.
  private async sendOneFinished(finished: SessionResponse): Promise<SendOutcome> {
    let session = finished;
    for (;;) {
      try {
        const saved = await this.api.save(session.id, toSessionRequest(session));
        this.markSent();
        await this.preload.addFinished({ ...session, version: saved.version }, true);
        return 'sent';
      } catch (error) {
        const conflict = conflictOf(error);
        if (!conflict) {
          return this.failureOf(error);
        }
        if (conflict.kind === 'anotherInProgress') {
          // The API never answers a finished save so (only a session in progress clashes with another); kept on the
          // device like any refused save rather than asked about with choices that don't fit it.
          return 'failed';
        }
        const choice = await this.conflictPrompt.ask({ ...conflict, mine: session });
        const other = conflict.other;
        if (choice === 'takeOther') {
          await this.preload.dropFinished(session.id);
          // Still in progress on the other device: this one shows it, unless it has a session of its own.
          if (other && !other.finishedAt && !this.session()) {
            await this.showRemote(other);
          }
          return 'sent';
        }
        if (other && !other.finishedAt) {
          // Finishing it over the other device's version.
          session = { ...session, version: other.version };
        } else {
          // Finished or discarded there: this device's sets become a session of their own.
          const copy = asNewSession(session);
          await this.preload.addFinished(copy, false);
          await this.preload.dropFinished(session.id);
          session = copy;
        }
      }
    }
  }

  // Why a request that isn't a conflict failed, for what sync does next: the API out of reach is noted, an ended login
  // stops the retries until the next login.
  private failureOf(error: unknown) {
    const failure = requestFailure(error);
    if (failure === 'unreachable') {
      this.connectivity.markUnreachable();
    } else if (failure === 'loginEnded') {
      this.cancelRetry();
    }
    return failure;
  }

  // What waits is sent: the change to the session in progress and the sessions finished on this device.
  private sync() {
    this.saveNow();
    void this.sendFinished();
  }

  // The API took a save: it is reachable, and the next retry waits the shortest time again.
  private markSent() {
    this.connectivity.markReachable();
    this.retryAttempt = 0;
  }

  // Tries again later, unless a retry is already waiting or the login ended (the next login sends it).
  private scheduleRetry() {
    if (this.retryTimer !== undefined || this.auth.loginExpired()) {
      return;
    }
    this.retryTimer = setTimeout(() => {
      this.retryTimer = undefined;
      this.sync();
    }, retryDelayMs(this.retryAttempt++));
  }

  private cancelRetry() {
    clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
  }

  // Asks which version of the session in progress to keep after a save got a conflict, and does what the user chose.
  // One conflict at a time: a conflict met meanwhile waits for the one being resolved, and is asked about only if
  // saving is still stopped then (the answer to the first may have settled it). Doing what the user chose may meet a
  // new conflict (the other session changed again), which is asked about in turn.
  private resolveConflict(error: unknown) {
    const resolution = (this.conflictResolution ?? Promise.resolve()).then(() =>
      this.savingStopped() ? this.resolveEachConflict(error) : undefined,
    );
    this.conflictResolution = resolution;
    void resolution.finally(() => {
      if (this.conflictResolution === resolution) {
        this.conflictResolution = null;
      }
    });
    return resolution;
  }

  private async resolveEachConflict(error: unknown) {
    let conflict = conflictOf(error);
    while (conflict) {
      const mine = this.session();
      if (!mine) {
        return;
      }
      const choice = await this.conflictPrompt.ask({ ...conflict, mine });
      // Changes stop while the dialog is open; only another user's login replaces the session meanwhile.
      if (this.session()?.id !== mine.id) {
        return;
      }
      try {
        conflict = conflictOf(await this.applyChoice(conflict, choice, mine));
      } catch (failure) {
        // Only finishing or discarding the other session in progress throws: this one's own save never does.
        const next = conflictOf(failure);
        if (next) {
          // It changed meanwhile: asked about again as it is now, unless it is no longer in progress.
          conflict = next.other && !next.other.finishedAt ? { kind: 'anotherInProgress', other: next.other } : null;
          if (!conflict) {
            conflict = conflictOf(await this.resend());
          }
        } else {
          // It couldn't be finished or discarded now: this one waits, and its next save asks again.
          conflict = null;
          this.unsaved = true;
          this.saveState.set(failedSaveState(failure));
          if (this.failureOf(failure) !== 'loginEnded') {
            this.scheduleRetry();
          }
        }
      }
    }
  }

  // Does what the user chose; resolves with the error when the save it ends with got a conflict.
  private async applyChoice(conflict: Conflict, choice: SessionConflictChoice, mine: SessionResponse) {
    const other = conflict.other;
    if (choice === 'takeOther') {
      this.unsaved = false;
      if (!other) {
        this.show(null, null, new Map());
        this.persist();
      } else if (other.finishedAt) {
        await this.preload.addFinished(other, true);
        this.show(null, null, new Map());
        this.persist();
        void this.preload.refresh();
      } else {
        await this.showRemote(other);
      }
      return null;
    }
    if (conflict.kind === 'anotherInProgress' && other) {
      // Only one session is in progress: the other one is finished or discarded, at the version shown.
      const finishedAt = choice === 'finishOther' ? lastLoggedAt(other) : null;
      if (finishedAt) {
        await this.api.save(other.id, toSessionRequest({ ...other, finishedAt }));
        void this.preload.refresh();
      } else {
        await this.api.discard(other.id, other.version);
      }
    } else if (other && !other.finishedAt) {
      // Saved over the other device's version.
      this.session.set({ ...mine, version: other.version });
    } else {
      // Finished or discarded there: this device's sets become a session of their own.
      const copy = asNewSession(mine);
      this.show(copy, this.start(), this.prefills());
    }
    return this.resend();
  }

  // Saves the session in progress at once, as the user chose to keep it; resolves with the error of a new conflict.
  private resend() {
    this.unsaved = true;
    this.saveState.set('saving');
    this.persist();
    return this.save();
  }

  // Shows a session the API holds, in progress on another device, with what it started from (from the API when the
  // preload doesn't hold it; without it when it can't be asked).
  private async showRemote(remote: SessionResponse) {
    this.unsaved = false;
    let start = this.start()?.routineId === remote.routineId ? this.start() : null;
    let prefills = new Map<string, ExercisePrefillResponse>();
    try {
      [start, prefills] = await Promise.all([start ?? this.startOf(remote.routineId), this.loadPrefills(remote)]);
    } catch {
      // Shown without the previous numbers it can't get now.
    }
    this.show(remote, start, prefills);
    this.persist();
  }

  // Another user logged in: nothing of this session stays in memory.
  private forget() {
    clearTimeout(this.saveTimer);
    this.cancelRetry();
    this.retryAttempt = 0;
    this.unsaved = false;
    this.loaded = false;
    this.askedAboutForgotten = false;
    this.show(null, null, new Map());
  }

  private async loadPrefills(session: SessionResponse) {
    const exerciseIds = [
      ...new Set(
        session.exercises.filter((exercise) => exercise.kind !== 'ROUTINE').map((exercise) => exercise.exerciseId),
      ),
    ];
    const prefills = await Promise.all(exerciseIds.map((exerciseId) => this.preloadedOrFetchedPrefill(exerciseId)));
    return new Map(prefills.map((prefill) => [prefill.exerciseId, prefill]));
  }

  // From the preload like the start data; from the API for an exercise it doesn't hold.
  private async preloadedOrFetchedPrefill(exerciseId: string) {
    return this.preload.prefillOf(exerciseId) ?? (await this.api.getPrefill(exerciseId));
  }

  private async prefillOf(exerciseId: string) {
    const prefill = this.prefills().get(exerciseId) ?? (await this.preloadedOrFetchedPrefill(exerciseId));
    this.prefills.update((prefills) => new Map([...prefills, [exerciseId, prefill]]));
    return prefill;
  }

  // Saves the session; resolves with the error when it got a conflict, for the caller to ask about.
  private async send(session: SessionResponse): Promise<unknown> {
    this.unsaved = false;
    this.saveState.set('saving');
    try {
      const saved = await this.api.save(session.id, toSessionRequest(session));
      this.markSent();
      // Changes made while the save was on its way stay: only the new version comes from the answer.
      this.session.update((current) => (current?.id === saved.id ? { ...current, version: saved.version } : current));
      this.saveState.set(this.unsaved ? 'saving' : 'saved');
    } catch (error) {
      this.unsaved = true;
      this.saveState.set(failedSaveState(error));
      this.persist();
      if (conflictOf(error)) {
        return error;
      }
      if (this.failureOf(error) !== 'loginEnded') {
        this.scheduleRetry();
      }
      return null;
    }
    this.persist();
    return null;
  }
}

// A conflict the user is asked about: its kind and the other version (none once discarded).
interface Conflict {
  readonly kind: SessionConflictKind;
  readonly other: SessionResponse | null;
}

// The conflict a save (or a delete) got: a 409 with the stored session, or a 404 for one discarded elsewhere; null
// for any other failure.
function conflictOf(error: unknown): Conflict | null {
  const conflict = sessionConflict(error);
  if (conflict) {
    return {
      kind: conflict.reason === 'STALE_VERSION' ? 'changedElsewhere' : 'anotherInProgress',
      other: conflict.session,
    };
  }
  return isStatus(error, HttpStatusCode.NotFound) ? { kind: 'discardedElsewhere', other: null } : null;
}

// What sending a finished session came to: `sent` (or dropped, the user taking the other version), or why it wasn't.
type SendOutcome = 'sent' | RequestFailure;

// Why a request failed, when it isn't a conflict: the API out of reach (status 0, 502, 503, 504), the login ended
// (401), or any other error.
type RequestFailure = 'unreachable' | 'loginEnded' | 'failed';

function requestFailure(error: unknown): RequestFailure {
  if (isUnreachable(error)) {
    return 'unreachable';
  }
  return isStatus(error, HttpStatusCode.Unauthorized) ? 'loginEnded' : 'failed';
}

// What the screen says after a save failed.
function failedSaveState(error: unknown): SaveState {
  const conflict = conflictOf(error);
  if (conflict) {
    return conflict.kind === 'discardedElsewhere' ? 'discarded' : 'conflict';
  }
  // Kept on this device either way: sent once the connection is back, or after the next login.
  return requestFailure(error) === 'failed' ? 'failed' : 'offline';
}
