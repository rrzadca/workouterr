import { httpResource } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import {
  type ExerciseResponse,
  ListExercisesResponse,
  type SessionExerciseResponse,
  type SessionStartEntryResponse,
} from '@workouterr/api-client';
import { LiveSession } from './live-session';
import { loggedSetCount, nextSet } from './session-changes';
import { SessionExercise } from './session-exercise';

// The live session (project scope, Session tracking; docs/design/screens/SessionScreen.jsx): a card per exercise,
// in the session's order, and beside them how far each one is. The session comes from `LiveSession` (just started,
// or the one in progress after a reload); without one the start page shows instead. Every exercise is loaded,
// archived ones included, for each one's metrics and steps.
@Component({
  imports: [RadButton, RadIcon, RadSpinner, SessionExercise, TranslocoDirective],
  selector: 'app-session',
  templateUrl: './session.html',
})
export class Session {
  private readonly router = inject(Router);
  protected readonly liveSession = inject(LiveSession);

  protected readonly sessionLoad = signal<'loading' | 'failed' | 'loaded'>('loading');
  private readonly activeExercises = httpResource(() => ({ url: '/api/exercises', params: { archived: false } }), {
    parse: ListExercisesResponse.parse,
  });
  private readonly archivedExercises = httpResource(() => ({ url: '/api/exercises', params: { archived: true } }), {
    parse: ListExercisesResponse.parse,
  });
  protected readonly exercises = computed(() => {
    if (!this.activeExercises.hasValue() || !this.archivedExercises.hasValue()) {
      return null;
    }
    return new Map<string, ExerciseResponse>(
      [...this.activeExercises.value(), ...this.archivedExercises.value()].map((exercise) => [exercise.id, exercise]),
    );
  });
  protected readonly entries = computed(
    () =>
      new Map<string, SessionStartEntryResponse>(
        (this.liveSession.start()?.entries ?? []).map((entry) => [entry.routineEntryId, entry]),
      ),
  );
  protected readonly session = this.liveSession.session;
  protected readonly next = computed(() => {
    const session = this.session();
    return session ? nextSet(session) : null;
  });
  protected readonly failed = computed(
    () => this.sessionLoad() === 'failed' || !!(this.activeExercises.error() || this.archivedExercises.error()),
  );
  protected readonly loaded = computed(() => this.sessionLoad() === 'loaded' && this.exercises() !== null);

  constructor() {
    void this.loadSession();
  }

  protected retry() {
    for (const resource of [this.activeExercises, this.archivedExercises]) {
      if (resource.error()) {
        resource.reload();
      }
    }
    if (this.sessionLoad() === 'failed') {
      void this.loadSession();
    }
  }

  protected loggedCount(exercise: SessionExerciseResponse) {
    return loggedSetCount([exercise]);
  }

  // The set to do next, when it belongs to this exercise.
  protected nextSetIdOf(exercise: SessionExerciseResponse) {
    const next = this.next();
    return next?.exerciseId === exercise.id ? next.setId : null;
  }

  private async loadSession() {
    this.sessionLoad.set('loading');
    try {
      if (!(await this.liveSession.load())) {
        await this.router.navigate(['/']);
        return;
      }
      this.sessionLoad.set('loaded');
    } catch {
      this.sessionLoad.set('failed');
    }
  }
}
