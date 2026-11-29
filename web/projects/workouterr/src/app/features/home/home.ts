import { httpResource } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import { ListRoutinesResponse, type RoutineResponse } from '@workouterr/api-client';
import { requestErrorKind, type RequestErrorKind } from '../../core/api/request-error';
import { pluralKey } from '../../shared/utils/plural';
import { LiveSession } from '../session/live-session';
import { loggedSetCount, setCount } from '../session/session-changes';

// The start page (docs/design/screens/StartScreen.jsx): the session in progress, if there is one, to go back to;
// else a routine to start. Starting saves the new session straight away and opens it. The plan's suggestion comes
// with training plans (plan task 44); finishing or discarding a session in progress, with task 34.
@Component({
  imports: [RadButton, RadSpinner, TranslocoDirective],
  selector: 'app-home',
  templateUrl: './home.html',
})
export class Home {
  private readonly router = inject(Router);
  private readonly transloco = inject(TranslocoService);
  private readonly liveSession = inject(LiveSession);

  protected readonly sessionLoad = signal<'loading' | 'failed' | 'loaded'>('loading');
  // The routine being started, while its start data and first save are on their way.
  protected readonly starting = signal<string | null>(null);
  protected readonly startError = signal<RequestErrorKind | null>(null);
  // Set when a start found a session in progress from another device, which shows instead.
  protected readonly startedElsewhere = signal(false);
  protected readonly routines = httpResource(() => ({ url: '/api/routines', params: { archived: false } }), {
    parse: ListRoutinesResponse.parse,
  });
  protected readonly inProgress = computed(() => {
    const session = this.liveSession.session();
    if (!session) {
      return null;
    }
    const startedAt = new Intl.DateTimeFormat(this.transloco.getActiveLang(), { timeStyle: 'short' }).format(
      new Date(session.startedAt),
    );
    return {
      routineName: session.routineName,
      startedAt,
      logged: loggedSetCount(session.exercises),
      total: setCount(session.exercises),
    };
  });
  protected readonly failed = computed(() => this.sessionLoad() === 'failed' || !!this.routines.error());
  protected readonly loaded = computed(() => this.sessionLoad() === 'loaded' && this.routines.hasValue());

  constructor() {
    void this.loadSession();
  }

  protected retry() {
    if (this.routines.error()) {
      this.routines.reload();
    }
    if (this.sessionLoad() === 'failed') {
      void this.loadSession();
    }
  }

  // "3 exercises", in the language's plural form.
  protected entryCount(routine: RoutineResponse) {
    const count = routine.entries.length;
    return this.transloco.translate(pluralKey('routines.exerciseCount', count, this.transloco.getActiveLang()), {
      count,
    });
  }

  protected async start(routine: RoutineResponse) {
    if (this.starting()) {
      return;
    }
    this.starting.set(routine.id);
    this.startError.set(null);
    try {
      if (await this.liveSession.begin(routine.id)) {
        await this.router.navigate(['/session']);
      } else {
        this.startedElsewhere.set(true);
      }
    } catch (error) {
      this.startError.set(requestErrorKind(error));
    } finally {
      this.starting.set(null);
    }
  }

  protected resume() {
    void this.router.navigate(['/session']);
  }

  private async loadSession() {
    this.sessionLoad.set('loading');
    try {
      await this.liveSession.load();
      this.sessionLoad.set('loaded');
    } catch {
      this.sessionLoad.set('failed');
    }
  }
}
