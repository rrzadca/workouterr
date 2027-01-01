import { httpResource } from '@angular/common/http';
import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadDialog, type RadDialogRef } from '@rrzadca/radinf-ui/dialog';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import { ListRoutinesResponse } from '@workouterr/api-client';
import { LanguageService } from '../../core/i18n/language';
import { PageDate } from '../../core/utils/page-date';
import {
  EntryDetailsDialog,
  type EntryDetailsDialogData,
  type EntryToShow,
} from '../history/entry-details-dialog/entry-details-dialog';
import { ActivePlanService } from '../plans/active-plan';
import { rotationSteps } from '../plans/rotation-chips/rotation-chips';
import { LiveSession } from '../session/services/live-session';
import { loggedSetCount, setCount } from '../session/services/session-changes';
import { SessionStarter } from '../session/services/session-starter';
import { PageLayout } from '../../layout/page-layout/page-layout';
import { NextTrainingCard, type NextTraining } from './next-training-card/next-training-card';
import { SessionInProgressCard, type SessionProgress } from './session-in-progress-card/session-in-progress-card';
import { WeekCard } from './week-card/week-card';
import { WeekNavigation } from './week-card/week-navigation';
import { YearCard } from './year-card/year-card';

// The start page (docs/design/screens/StartScreen.jsx): a week with its finished sessions and stored activities (the
// current one when the page opens; the card moves between weeks), then the session in progress, if there is one, to go
// back to; else the active plan's suggestion (the next routine in its rotation) to start, or a hint to pick a routine
// or set a plan. Any other routine starts from the routines page. A session that looks forgotten opens its own page,
// which offers to finish it. The year's card is last, and loads on its own, so the page never waits for it.
// The plan, its routines and the week (by its dates, `WeekNavigation`) come from the API on every visit (the rotation
// moves with every finished session); a week that can't be loaded shows nothing done, while the page waits for the rest
// or offers to try again.
// Tapping an entry of the week opens its details in a dialog. A session changed there changes the week, the year and the
// rotation, which are all asked for again under the dialog, with what is on the page staying until the answers.
// The next training's card opens what is in it in a dialog of its own (`NextTrainingDialog`).
@Component({
  host: { '(document:visibilitychange)': 'pageDate.readAgain()' },
  imports: [
    NextTrainingCard,
    PageLayout,
    RadButton,
    RadSpinner,
    SessionInProgressCard,
    TranslocoDirective,
    WeekCard,
    YearCard,
  ],
  providers: [PageDate, SessionStarter, WeekNavigation],
  selector: 'app-home',
  templateUrl: './home.html',
})
export class Home {
  private readonly router = inject(Router);
  private readonly dialog = inject(RadDialog);
  private readonly languages = inject(LanguageService);
  private readonly liveSession = inject(LiveSession);
  protected readonly starter = inject(SessionStarter);
  private readonly activePlans = inject(ActivePlanService);
  // The date both cards count from.
  protected readonly pageDate = inject(PageDate);
  // Injected here, not only in the card, so the first week loads with the rest of the page.
  protected readonly week = inject(WeekNavigation);

  private readonly weekCard = viewChild(WeekCard);
  private readonly yearCard = viewChild(YearCard);
  private readonly sessionCard = viewChild(SessionInProgressCard);
  private openDetails: Pick<RadDialogRef, 'close'> | null = null;
  // The next training's dialog, which its card opens. Stays true when a session takes the card's place under it.
  protected isTrainingOpen = false;

  protected readonly sessionLoad = signal<'loading' | 'failed' | 'loaded'>('loading');
  // The active routines, for the suggestion's name, description and exercise count.
  private readonly routines = httpResource(() => ({ url: '/api/routines', params: { archived: false } }), {
    parse: ListRoutinesResponse.parse,
  });
  protected readonly inProgress = computed<SessionProgress | null>(() => {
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
  // (A resource's value can't be read while it is in error: `hasValue` first.)
  protected readonly activePlan = computed(() =>
    this.activePlans.activePlan.hasValue() ? this.activePlans.activePlan.value() : null,
  );
  // The plan's suggestion: the routine its rotation gives next, and the rotation as chips. Null without an active plan
  // (or before the routines arrive).
  protected readonly suggestion = computed<NextTraining | null>(() => {
    const active = this.activePlan();
    const routineList = this.routines.hasValue() ? this.routines.value() : null;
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
  protected readonly failed = computed(
    () => this.sessionLoad() === 'failed' || !!this.activePlans.activePlan.error() || !!this.routines.error(),
  );
  // The page waits for the first week too, so its ticks and entries don't appear after the rest; it shows none when
  // they fail. Later weeks load inside the card.
  private readonly allLoaded = computed(
    () =>
      this.sessionLoad() === 'loaded' &&
      !this.activePlans.activePlan.isLoading() &&
      this.activePlans.activePlan.status() !== 'idle' &&
      this.routines.hasValue() &&
      this.week.firstLoadDone(),
  );
  // Once true, it stays so while the plan is asked for again after a change: hidden for a moment, the cards would lose the
  // year shown and the focus.
  protected readonly loaded = linkedSignal<boolean, boolean>({
    source: this.allLoaded,
    computation: (allLoaded, previous) => previous?.value === true || allLoaded,
  }).asReadonly();

  constructor() {
    // Starting from the next training's dialog found a session from another device: its card came in place of the button
    // the focus would return to.
    afterRenderEffect(() => {
      const sessionCard = this.sessionCard();
      if (sessionCard && this.starter.inProgressNotice() === 'startedElsewhere' && this.isTrainingOpen) {
        this.isTrainingOpen = false;
        sessionCard.focusResume();
      }
    });
    // The rotation moves with every finished session, so the page asks again each time it opens.
    this.activePlans.reload();
    void this.loadSession();
    // The dialogs close by themselves only on Back, not when the login ends.
    inject(DestroyRef).onDestroy(() => this.openDetails?.close());
  }

  protected openEntry({ kind, id, title }: EntryToShow) {
    let isGone = false;
    let isWeekStale = false;
    const dialogRef = this.dialog.open<unknown, EntryDetailsDialogData>(EntryDetailsDialog, {
      data: {
        entry: { kind, id, title },
        onChange: (change) => {
          isGone = change !== 'changed';
          if (change === 'notFound') {
            isWeekStale = true;
          } else {
            this.reloadAfterChange();
          }
        },
      },
    });
    this.openDetails = dialogRef;
    dialogRef.closed.subscribe(() => {
      this.openDetails = null;
      if (isWeekStale) {
        this.week.reload();
      }
      // Set here, not left to the dialog: Safari doesn't focus a tapped button, so the dialog can't know where to return.
      // No card: the plan couldn't be loaded after a change, and the page shows only its message.
      if (isGone) {
        this.weekCard()?.focusTitle();
      } else {
        this.weekCard()?.focusEntry(id);
      }
    });
  }

  protected retry() {
    for (const resource of [this.activePlans.activePlan, this.routines]) {
      if (resource.error()) {
        resource.reload();
      }
    }
    // A failed week isn't a page error, but when nothing could be loaded it failed too.
    this.week.reloadIfFailed();
    if (this.sessionLoad() === 'failed') {
      void this.loadSession();
    }
  }

  protected openRoutines() {
    void this.router.navigate(['/routines']);
  }

  protected openPlans() {
    void this.router.navigate(['/plans']);
  }

  private reloadAfterChange() {
    this.week.reload();
    this.yearCard()?.reload();
    this.activePlans.reload();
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
