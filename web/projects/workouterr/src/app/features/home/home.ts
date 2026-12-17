import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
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
import { pluralKey } from '../../core/utils/plural';
import { RotationChips, rotationSteps } from '../plans/rotation-chips/rotation-chips';
import { LiveSession } from '../session/services/live-session';
import { loggedSetCount, setCount } from '../session/services/session-changes';
import { SessionPreload } from '../session/services/session-preload';
import { SessionStarter } from '../session/services/session-starter';
import { SidebarToggle } from '../../layout/sidebar-toggle/sidebar-toggle';
import { WeekCard } from './week-card/week-card';
import { openNewVersionDialog } from '../../layout/new-version-dialog/new-version-dialog';

// The start page (docs/design/screens/StartScreen.jsx): the current week with its finished sessions, then the session in
// progress, if there is one, to go back to; else the active plan's suggestion (the next routine in its rotation) to
// start, or a hint to pick a routine or set a plan. Any other routine starts from the routines page. A session that
// looks forgotten opens its own page, which offers to finish it.
// The plan and the week come from the preload (`SessionPreload`), refreshed on every visit: without a connection the
// page shows the copy kept on this device, says so, and still starts the suggestion.
// A new build of the app, once the service worker has downloaded it, is offered here: the one page that knows no
// session is in progress (project scope, Non-functional requirements → old clients: never during a session).
@Component({
  imports: [SidebarToggle, RadBadge, RadButton, RadIcon, RadSpinner, RotationChips, TranslocoDirective, WeekCard],
  providers: [SessionStarter],
  selector: 'app-home',
  templateUrl: './home.html',
})
export class Home {
  private readonly router = inject(Router);
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);
  private readonly liveSession = inject(LiveSession);
  private readonly dialog = inject(RadDialog);
  protected readonly starter = inject(SessionStarter);
  private readonly preload = inject(SessionPreload);
  private readonly appUpdate = inject(AppUpdate);
  protected readonly connectivity = inject(Connectivity);

  protected readonly sessionLoad = signal<'loading' | 'failed' | 'loaded'>('loading');
  // Whether the preload is on its way; `failed` when there is none, neither from the API nor kept on this device.
  private readonly preloadLoad = signal<'loading' | 'failed' | 'loaded'>('loading');
  private readonly routines = computed(() => this.preload.preload()?.routines ?? null);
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
  protected readonly recentSessions = this.preload.recentSessions;
  protected readonly failed = computed(() => this.sessionLoad() === 'failed' || this.preloadLoad() === 'failed');
  protected readonly loaded = computed(() => this.sessionLoad() === 'loaded' && this.preloadLoad() === 'loaded');

  constructor() {
    // The rotation and the prefill move with every finished session, so the page asks again each time it opens.
    void this.loadPreload();
    void this.loadSession();
    // Once per page load, when a new build is ready and no session is in progress or being started. `untracked`:
    // opening the dialog renders its content, whose signal reads must not become this effect's dependencies.
    effect(() => {
      const idle = this.sessionLoad() === 'loaded' && !this.liveSession.session() && !this.starter.starting();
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

  protected openRoutines() {
    void this.router.navigate(['/routines']);
  }

  protected openPlans() {
    void this.router.navigate(['/plans']);
  }

  private offerNewVersion() {
    if (this.appUpdate.takeOffer()) {
      openNewVersionDialog(this.dialog, 'offered');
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
