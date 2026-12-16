import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadBadge } from '@rrzadca/radinf-ui/badge';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadDialog } from '@rrzadca/radinf-ui/dialog';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import type { RoutineResponse } from '@workouterr/api-client';
import { AppUpdate } from '../../core/app-update/app-update';
import { Connectivity } from '../../core/offline/connectivity';
import { LanguageService } from '../../core/i18n/language';
import { requestErrorKind, type RequestErrorKind } from '../../core/api/request-error';
import { pluralKey } from '../../shared/utils/plural';
import { RotationChips, rotationSteps } from '../plans/rotation-chips';
import { LiveSession } from '../session/live-session';
import { loggedSetCount, setCount } from '../session/session-changes';
import { SessionPreload } from '../session/session-preload';
import {
  SessionInProgressDialog,
  sessionInProgressDescriptionId,
  type SessionInProgressChoice,
  type SessionInProgressDialogData,
} from './session-in-progress-dialog';
import { SidebarToggle } from '../../layout/sidebar-toggle/sidebar-toggle';
import {
  NewVersionDialog,
  type NewVersionDialogData,
  newVersionDescriptionId,
} from '../../layout/new-version-dialog/new-version-dialog';

// The start page (docs/design/screens/StartScreen.jsx): the session in progress, if there is one, to go back to; else
// the active plan's suggestion (the next routine in its rotation), or a hint to set a plan; and every routine to start
// instead. Starting saves the new session straight away and opens it, with the plan entry the rotation gives its routine
// (none for a routine outside the plan); with a session in progress it asks first: back to that session (to finish it
// there), or discard it and start. A session that looks forgotten opens its own page, which offers to finish it.
// Routines and the plan come from the preload (`SessionPreload`), refreshed on every visit: without a connection the
// page shows the copy kept on this device, says so, and still starts any routine.
// A new build of the app, once the service worker has downloaded it, is offered here: the one page that knows no
// session is in progress (project scope, Non-functional requirements → old clients: never during a session).
@Component({
  imports: [SidebarToggle, RadBadge, RadButton, RadIcon, RadSpinner, RotationChips, TranslocoDirective],
  selector: 'app-home',
  templateUrl: './home.html',
})
export class Home {
  private readonly router = inject(Router);
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);
  private readonly liveSession = inject(LiveSession);
  private readonly dialog = inject(RadDialog);
  private readonly preload = inject(SessionPreload);
  private readonly appUpdate = inject(AppUpdate);
  protected readonly connectivity = inject(Connectivity);

  protected readonly sessionLoad = signal<'loading' | 'failed' | 'loaded'>('loading');
  // Whether the preload is on its way; `failed` when there is none, neither from the API nor kept on this device.
  private readonly preloadLoad = signal<'loading' | 'failed' | 'loaded'>('loading');
  // The routine being started, while its start data and first save are on their way.
  protected readonly starting = signal<string | null>(null);
  protected readonly startError = signal<RequestErrorKind | null>(null);
  // Why the session in progress shows instead of the routine started: it was started on another device (found when
  // starting), or it changed on another device since this page loaded it (found when discarding it).
  protected readonly inProgressNotice = signal<'startedElsewhere' | 'changedElsewhere' | null>(null);
  protected readonly routines = computed(() => this.preload.preload()?.routines ?? null);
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
  protected readonly activePlan = computed(() => this.preload.preload()?.activePlan ?? null);
  // For each routine of the active plan, the entry a session started from it is done for.
  private readonly planEntryByRoutine = computed(
    () => new Map(this.activePlan()?.rotation.choices.map((choice) => [choice.routineId, choice.planEntryId])),
  );
  // The plan's suggestion: the routine its rotation gives next, and the rotation as chips. Null without an active plan
  // (or before the routines arrive).
  protected readonly suggestion = computed(() => {
    const active = this.activePlan();
    const routineList = this.routines();
    if (!active || !routineList) {
      return null;
    }
    const routines = new Map(routineList.map((routine) => [routine.id, routine]));
    const next = active.plan.entries.find((entry) => entry.id === active.rotation.nextEntryId);
    const routine = next && routines.get(next.routineId);
    if (!next || !routine) {
      return null;
    }
    return {
      planName: active.plan.name,
      routine,
      entryId: next.id,
      steps: rotationSteps(active.plan.entries, (routineId) => routines.get(routineId)?.name ?? ''),
    };
  });
  protected readonly failed = computed(() => this.sessionLoad() === 'failed' || this.preloadLoad() === 'failed');
  protected readonly loaded = computed(() => this.sessionLoad() === 'loaded' && this.preloadLoad() === 'loaded');

  constructor() {
    // The rotation and the prefill move with every finished session, so the page asks again each time it opens.
    void this.loadPreload();
    void this.loadSession();
    // Once per page load, when a new build is ready and no session is in progress or being started. `untracked`:
    // opening the dialog renders its content, whose signal reads must not become this effect's dependencies.
    effect(() => {
      const idle = this.sessionLoad() === 'loaded' && !this.liveSession.session() && !this.starting();
      if (idle && this.appUpdate.updateReady()) {
        untracked(() => this.offerNewVersion());
      }
    });
  }

  protected retry() {
    if (this.preloadLoad() === 'failed') {
      void this.loadPreload();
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

  private offerNewVersion() {
    if (this.appUpdate.takeOffer()) {
      this.dialog.open<unknown, NewVersionDialogData>(NewVersionDialog, {
        data: { reason: 'offered' },
        size: 'sm',
        ariaDescribedby: newVersionDescriptionId,
      });
    }
  }

  private async loadPreload() {
    this.preloadLoad.set('loading');
    try {
      this.preloadLoad.set((await this.preload.load({ fresh: true })) ? 'loaded' : 'failed');
    } catch {
      this.preloadLoad.set('failed');
    }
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
