import { HttpErrorResponse, HttpStatusCode } from '@angular/common/http';
import { DOCUMENT, effect, inject, Injectable, signal } from '@angular/core';
import type { SessionResponse, SessionStartResponse } from '@workouterr/api-client';
import { RestTimer } from './rest-timer';
import { ScreenWakeLock } from './screen-wake-lock';
import { SessionApi, sessionConflict } from './session-api';
import { startSession, toSessionRequest } from './session-changes';

// How long the screen waits after a change before saving, so a run of + taps is one save, not one each.
export const saveDelayMs = 1500;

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

  readonly session = signal<SessionResponse | null>(null);
  readonly start = signal<SessionStartResponse | null>(null);
  readonly saveState = signal<SaveState>('saved');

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
      this.start.set(session ? await this.api.getStart(session.routineId) : null);
      this.session.set(session);
      this.saveState.set('saved');
      this.restTimer.keepOnlyFor(session?.id ?? null);
      this.loaded = true;
    }
    return this.session();
  }

  // Starts a session of the routine and saves it at once, so the API holds it (and refuses a second one) before the
  // first set is logged. False when another session is in progress (started on another device): that one is loaded
  // instead. Rejects when the API can't answer, as for any other failed request.
  async begin(routineId: string) {
    const start = await this.api.getStart(routineId);
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const session = startSession(start, new Date().toISOString(), timeZone);
    try {
      const saved = await this.api.save(session.id, toSessionRequest(session));
      this.start.set(start);
      this.session.set(saved);
      this.saveState.set('saved');
      this.restTimer.keepOnlyFor(saved.id);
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
    this.session.set(null);
    this.start.set(null);
    this.saveState.set('saved');
    this.restTimer.keepOnlyFor(null);
    return true;
  }

  // Applies a change to the session and saves it once changes stop. Ignored once saving has stopped (a conflict, a
  // session discarded elsewhere): the screen says so instead.
  change(apply: (session: SessionResponse) => SessionResponse) {
    const session = this.session();
    if (!session || this.saveState() === 'conflict' || this.saveState() === 'discarded') {
      return;
    }
    this.session.set(apply(session));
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
