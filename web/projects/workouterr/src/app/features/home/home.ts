import { httpResource } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadDialog } from '@rrzadca/radinf-ui/dialog';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import { ListRoutinesResponse, type RoutineResponse } from '@workouterr/api-client';
import { LanguageService } from '../../core/i18n/language';
import { requestErrorKind, type RequestErrorKind } from '../../core/api/request-error';
import { pluralKey } from '../../shared/utils/plural';
import { LiveSession } from '../session/live-session';
import { loggedSetCount, setCount } from '../session/session-changes';
import {
  SessionInProgressDialog,
  sessionInProgressDescriptionId,
  type SessionInProgressChoice,
  type SessionInProgressDialogData,
} from './session-in-progress-dialog';
import { SidebarToggle } from '../../layout/sidebar-toggle/sidebar-toggle';

// The start page (docs/design/screens/StartScreen.jsx): the session in progress, if there is one, to go back to;
// and a routine to start. Starting saves the new session straight away and opens it; with a session in progress it asks
// first: back to that session (to finish it there), or discard it and start. A session that looks forgotten opens
// its own page, which offers to finish it. The plan's suggestion
// comes with training plans (plan task 44).
@Component({
  imports: [SidebarToggle, RadButton, RadSpinner, TranslocoDirective],
  selector: 'app-home',
  templateUrl: './home.html',
})
export class Home {
  private readonly router = inject(Router);
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);
  private readonly liveSession = inject(LiveSession);
  private readonly dialog = inject(RadDialog);

  protected readonly sessionLoad = signal<'loading' | 'failed' | 'loaded'>('loading');
  // The routine being started, while its start data and first save are on their way.
  protected readonly starting = signal<string | null>(null);
  protected readonly startError = signal<RequestErrorKind | null>(null);
  // Why the session in progress shows instead of the routine started: it was started on another device (found when
  // starting), or it changed on another device since this page loaded it (found when discarding it).
  protected readonly inProgressNotice = signal<'startedElsewhere' | 'changedElsewhere' | null>(null);
  protected readonly routines = httpResource(() => ({ url: '/api/routines', params: { archived: false } }), {
    parse: ListRoutinesResponse.parse,
  });
  protected readonly inProgress = computed(() => {
    const session = this.liveSession.session();
    if (!session) {
      return null;
    }
    const startedAt = new Intl.DateTimeFormat(this.languages.language(), { timeStyle: 'short' }).format(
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
    return this.transloco.translate(pluralKey('routines.exerciseCount', count, this.languages.language()), {
      count,
    });
  }

  protected async start(routine: RoutineResponse) {
    if (this.starting()) {
      return;
    }
    const inProgress = this.inProgress();
    if (inProgress) {
      const choice = await this.askAboutInProgress(inProgress);
      if (choice === 'resume') {
        this.resume();
      }
      if (choice !== 'discard') {
        return;
      }
    }
    this.starting.set(routine.id);
    this.startError.set(null);
    this.inProgressNotice.set(null);
    try {
      if (inProgress && !(await this.liveSession.discard())) {
        this.inProgressNotice.set('changedElsewhere');
      } else if (await this.liveSession.begin(routine.id)) {
        await this.router.navigate(['/session']);
      } else {
        this.inProgressNotice.set('startedElsewhere');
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

  private askAboutInProgress(data: SessionInProgressDialogData) {
    const dialogRef = this.dialog.open<SessionInProgressChoice, SessionInProgressDialogData>(SessionInProgressDialog, {
      data,
      role: 'alertdialog',
      size: 'sm',
      ariaDescribedby: sessionInProgressDescriptionId,
    });
    return firstValueFrom(dialogRef.closed);
  }

  private async loadSession() {
    this.sessionLoad.set('loading');
    try {
      await this.liveSession.load();
      // A forgotten session is offered to be finished on its own page.
      if (this.liveSession.looksForgotten()) {
        await this.router.navigate(['/session']);
        return;
      }
      this.sessionLoad.set('loaded');
    } catch {
      this.sessionLoad.set('failed');
    }
  }
}
