import { HttpClient } from '@angular/common/http';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import {
  GetSessionPreloadResponse,
  type RecentSessionResponse,
  type SessionPreloadResponse,
  type SessionResponse,
} from '@workouterr/api-client';
import { firstValueFrom } from 'rxjs';
import { isUnreachable } from '../../../core/api/request-error';
import { AuthService, userSwitchDetector } from '../../../core/auth/auth';
import { Connectivity } from '../../../core/offline/connectivity';
import { OfflineStore, type StoredFinishedSession } from '../../../core/offline/offline-store';
import { preloadedPrefill, preloadedStart } from './preloaded-start';
import { loggedSetCount } from './session-changes';

// A session finished on this device as the API sends the recent ones; null while it is in progress.
function asRecentSession(session: SessionResponse): RecentSessionResponse | null {
  const { id, startedAt, timeZone, finishedAt, routineName, exercises } = session;
  return finishedAt
    ? { id, startedAt, timeZone, finishedAt, routineName, loggedSets: loggedSetCount(exercises) }
    : null;
}

// What the device needs to start and finish any routine without a connection (project scope, Non-functional
// requirements → flaky connectivity): the preload (`GET /api/sessions/preload`), kept in IndexedDB and refreshed on every
// online load of the start page and after every finished session, and the sessions finished on this device since. The
// start page shows its plan, the routines page its routines when offline; every session starts from it, online or not.
@Injectable({ providedIn: 'root' })
export class SessionPreload {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly store = inject(OfflineStore);
  private readonly connectivity = inject(Connectivity);

  // The stored data's read, once per page load and user: callers at the same time share it.
  private reading: { readonly userId: string; readonly done: Promise<void> } | null = null;
  private refreshed = false;
  private refreshing: Promise<boolean> | null = null;
  private nextRefresh: Promise<boolean> | null = null;
  private readonly isAnotherUser = userSwitchDetector();

  readonly preload = signal<SessionPreloadResponse | null>(null);
  // Sessions finished on this device that the preload doesn't hold yet: unsent ones wait for the connection.
  readonly finished = signal<readonly StoredFinishedSession[]>([]);
  // Every session finished lately (about the last week), on any device: this device's own, and the API's others (one
  // just sent is in both for a moment). A preload stored before the API sent them has none.
  readonly recentSessions = computed(() => {
    const own = this.finished().flatMap(({ session }) => asRecentSession(session) ?? []);
    const ownIds = new Set(own.map((session) => session.id));
    return [...own, ...(this.preload()?.recentSessions ?? []).filter((session) => !ownIds.has(session.id))];
  });
  readonly unsent = computed(() => this.finished().filter((record) => !record.sent));

  constructor() {
    effect(() => {
      const userId = this.auth.currentUser()?.id;
      untracked(() => this.followUser(userId));
    });
  }

  // Another user logged in: nothing of the previous one's stays in memory (their stored data is deleted already).
  // Called by its own effect and by `LiveSession`'s before it sends anything, so the order of the two effects doesn't
  // matter: the previous user's finished sessions are never sent under the new login.
  followUser(userId: string | undefined) {
    if (this.isAnotherUser(userId)) {
      this.preload.set(null);
      this.finished.set([]);
    }
  }

  // The stored copy (once per page load), then the API's unless `fresh` is false and it was already asked this page
  // load. Resolves with the preload, from either; null when there is neither (never loaded online on this device).
  async load({ fresh }: { fresh: boolean }) {
    const userId = this.auth.currentUser()?.id;
    if (!userId) {
      return null;
    }
    if (this.reading?.userId !== userId) {
      this.refreshed = false;
      this.reading = { userId, done: this.readStored(userId) };
    }
    await this.reading.done;
    if (fresh || !this.refreshed) {
      await this.refresh();
    }
    return this.preload();
  }

  // Asks the API for a new preload and stores it; false when it couldn't be had (the stored one stays). One request at
  // a time: a call meanwhile waits for it, unless `afterChange` says the call follows a change the API holds (a history
  // edit) that the request on its way may have been asked before: it gets the next request, asked once that one ends
  // and shared by every such call meanwhile. The finished sessions sent before a request was asked are in its answer,
  // so they go.
  refresh({ afterChange = false }: { afterChange?: boolean } = {}): Promise<boolean> {
    if (!this.refreshing) {
      this.refreshing = this.fetch().finally(() => (this.refreshing = null));
      return this.refreshing;
    }
    if (!afterChange) {
      return this.refreshing;
    }
    this.nextRefresh ??= this.refreshing.then(() => {
      this.nextRefresh = null;
      return this.refresh();
    });
    return this.nextRefresh;
  }

  // Resolves once no read or request is on its way: the preload then holds every change this device asked it to fetch
  // (or the stored copy, when the API couldn't be reached).
  async settled() {
    await this.reading?.done;
    await (this.nextRefresh ?? this.refreshing);
  }

  // What the routine starts from on this device; null when the preload doesn't hold it.
  startOf(routineId: string) {
    const preload = this.preload();
    return preload ? preloadedStart(preload, routineId, this.finishedSessions()) : null;
  }

  // What a swapped or extra exercise starts from; null when the preload doesn't hold it.
  prefillOf(exerciseId: string) {
    const preload = this.preload();
    return preload ? preloadedPrefill(preload, exerciseId, this.finishedSessions()) : null;
  }

  // A session finished on this device: kept for the next prefill, and until `sent`, to be sent.
  async addFinished(session: SessionResponse, sent: boolean) {
    const userId = this.auth.currentUser()?.id;
    if (!userId) {
      return;
    }
    const record = { userId, session, sent };
    await this.store.writeFinishedSession(record);
    this.finished.update((finished) => [...finished.filter((other) => other.session.id !== session.id), record]);
  }

  // Forgets a finished session this device no longer sends: the user chose the other device's version, or it was
  // saved again under new IDs.
  async dropFinished(sessionId: string) {
    await this.store.deleteFinishedSession(sessionId);
    this.finished.update((finished) => finished.filter((record) => record.session.id !== sessionId));
  }

  private async readStored(userId: string) {
    const [stored, finished] = await Promise.all([
      this.store.readPreload(userId),
      this.store.readFinishedSessions(userId),
    ]);
    this.preload.set(stored?.preload ?? null);
    this.finished.set(finished);
  }

  private async fetch() {
    const userId = this.auth.currentUser()?.id;
    if (!userId) {
      return false;
    }
    const sentBefore = this.finished().filter((record) => record.sent);
    let preload: SessionPreloadResponse;
    try {
      preload = GetSessionPreloadResponse.parse(await firstValueFrom(this.http.get('/api/sessions/preload')));
    } catch (error) {
      if (isUnreachable(error)) {
        this.connectivity.markUnreachable();
      }
      return false;
    }
    this.connectivity.markReachable();
    // Logged out (or another user logged in) while it was on its way: not this user's to keep.
    if (this.auth.currentUser()?.id !== userId) {
      return false;
    }
    await this.store.writePreload({ userId, preload });
    await Promise.all(sentBefore.map((record) => this.store.deleteFinishedSession(record.session.id)));
    this.preload.set(preload);
    this.finished.update((finished) => finished.filter((record) => !sentBefore.includes(record)));
    this.refreshed = true;
    return true;
  }

  private finishedSessions() {
    return this.finished().map((record) => record.session);
  }
}
