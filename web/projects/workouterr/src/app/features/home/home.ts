import { httpResource } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadBadge } from '@rrzadca/radinf-ui/badge';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadDialog } from '@rrzadca/radinf-ui/dialog';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import { ListRoutinesResponse, type RoutineResponse } from '@workouterr/api-client';
import { LanguageService } from '../../core/i18n/language';
import { requestErrorKind, type RequestErrorKind } from '../../core/api/request-error';
import { pluralKey } from '../../shared/utils/plural';
import { ActivePlanService } from '../plans/active-plan';
import { RotationChips } from '../plans/rotation-chips';
import { LiveSession } from '../session/live-session';
import { loggedSetCount, setCount } from '../session/session-changes';
import {
  SessionInProgressDialog,
  sessionInProgressDescriptionId,
  type SessionInProgressChoice,
  type SessionInProgressDialogData,
} from './session-in-progress-dialog';
import { SidebarToggle } from '../../layout/sidebar-toggle/sidebar-toggle';

// The start page (docs/design/screens/StartScreen.jsx): the session in progress, if there is one, to go back to; else
// the active plan's suggestion (the next routine in its rotation), or a hint to set a plan; and every routine to start
// instead. Starting saves the new session straight away and opens it, with the plan entry the rotation gives its routine
// (none for a routine outside the plan); with a session in progress it asks first: back to that session (to finish it
// there), or discard it and start. A session that looks forgotten opens its own page, which offers to finish it.
@Component({
  imports: [SidebarToggle, RadBadge, RadButton, RadSpinner, RotationChips, TranslocoDirective],
  selector: 'app-home',
  templateUrl: './home.html',
})
export class Home {
  private readonly router = inject(Router);
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);
  private readonly liveSession = inject(LiveSession);
  private readonly dialog = inject(RadDialog);
  private readonly activePlans = inject(ActivePlanService);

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
  // The active plan with its rotation; null when none is active.
  protected readonly activePlan = computed(() => this.activePlans.activePlan.value() ?? null);
  // For each routine of the active plan, the entry a session started from it is done for.
  private readonly planEntryByRoutine = computed(
    () => new Map(this.activePlan()?.rotation.choices.map((choice) => [choice.routineId, choice.planEntryId])),
  );
  // The plan's suggestion: the routine its rotation gives next, and the rotation as chips. Null without an active plan
  // (or before the routines arrive).
  protected readonly suggestion = computed(() => {
    const active = this.activePlan();
    if (!active || !this.routines.hasValue()) {
      return null;
    }
    const routines = new Map(this.routines.value().map((routine) => [routine.id, routine]));
    const next = active.plan.entries.find((entry) => entry.id === active.rotation.nextEntryId);
    const routine = next && routines.get(next.routineId);
    if (!next || !routine) {
      return null;
    }
    return {
      planName: active.plan.name,
      routine,
      entryId: next.id,
      steps: active.plan.entries.map((entry) => ({
        entryId: entry.id,
        routineName: routines.get(entry.routineId)?.name ?? '',
      })),
    };
  });
  protected readonly failed = computed(
    () => this.sessionLoad() === 'failed' || !!this.routines.error() || !!this.activePlans.activePlan.error(),
  );
  protected readonly loaded = computed(
    () => this.sessionLoad() === 'loaded' && this.routines.hasValue() && this.activePlans.activePlan.hasValue(),
  );

  constructor() {
    void this.loadSession();
    // The rotation moves with every finished session, so the page asks again each time it opens.
    this.activePlans.reload();
  }

  protected retry() {
    if (this.routines.error()) {
      this.routines.reload();
    }
    if (this.activePlans.activePlan.error()) {
      this.activePlans.reload();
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

  // The active plan's entry a session of the routine is done for; null outside the plan (or without one).
  protected planEntryFor(routine: RoutineResponse) {
    return this.planEntryByRoutine().get(routine.id) ?? null;
  }

  // Starts the routine, done for the plan entry given (the suggestion's, or the rotation's choice for a routine picked
  // from the list), or for none.
  protected async start(routine: RoutineResponse, planEntryId: string | null) {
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
      } else if (await this.liveSession.begin(routine.id, planEntryId)) {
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

  protected openPlans() {
    void this.router.navigate(['/plans']);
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
