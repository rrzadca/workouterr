import { httpResource } from '@angular/common/http';
import {
  afterRenderEffect,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
  viewChild,
  type ElementRef,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadBadge } from '@rrzadca/radinf-ui/badge';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadFormInputRadio, RadFormInputRadioGroup } from '@rrzadca/radinf-ui/form-inputs/form-input-radio';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import {
  GetSessionResponse,
  ListActivitiesResponse,
  ListSessionsResponse,
  type SessionResponse,
} from '@workouterr/api-client';
import { loadState } from '../../core/api/load-state';
import { LanguageService } from '../../core/i18n/language';
import { PageLayout } from '../../layout/page-layout/page-layout';
import { activityView } from '../activities/activity-format';
import { ActivePlanService } from '../plans/active-plan';
import { ActivityCard } from './activity-card/activity-card';
import { loadExerciseLists } from './exercise-lists';
import {
  byMonth,
  entryFilters,
  filterEntries,
  historyEntries,
  type EntryFilter,
  type HistoryEntry,
} from './history-entries';
import { sessionStats, sessionSubtitle, type ExerciseViewFormat } from './history-format';
import { SessionChangesDialogs, type SessionChange } from './session-changes-dialogs';
import { SessionDetails } from './session-details/session-details';

// What was done, by month (project scope, Session tracking → Session history; docs/design/screens/HistoryScreen.jsx):
// the finished sessions and the stored activities in one list, beside the chosen one. A session's card has its
// exercises, targets, logged sets, marks and notes; "Edit" and "Delete" open dialogs that save through the live
// session's PUT and DELETE with the shown version, and every change reloads the active plan (its rotation). An
// activity's (`ActivityCard`) is read only. The page loads every exercise, archived ones too, for each one's metrics
// and steps: the sessions count as loaded only with them. When only the sessions or only the activities load, the page
// lists those, with a notice. The address names the entry shown (`?entry=<id>`), so a reload keeps it. Online only.
@Component({
  imports: [
    ActivityCard,
    PageLayout,
    RadBadge,
    RadButton,
    RadFormInputRadio,
    RadFormInputRadioGroup,
    RadIcon,
    RadSpinner,
    SessionDetails,
    TranslocoDirective,
  ],
  providers: [SessionChangesDialogs],
  selector: 'app-history',
  templateUrl: './history.html',
})
export class History {
  private readonly sessionChanges = inject(SessionChangesDialogs);
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);
  private readonly activePlans = inject(ActivePlanService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly filters = entryFilters;

  // The entry the page was opened with, until the list has scrolled to it or another is shown instead.
  private entryToReveal = this.route.snapshot.queryParamMap.get('entry');

  private readonly list = viewChild<ElementRef<HTMLElement>>('list');
  private readonly addressParams = toSignal(this.route.queryParamMap, { requireSync: true });
  // The entry the address names, then the one picked in the list, which the address follows. Null: the latest.
  private readonly pickedId = linkedSignal(() => this.addressParams().get('entry'));
  private readonly chosenFilter = signal<EntryFilter>('all');

  private readonly sessions = httpResource(() => '/api/sessions', { parse: ListSessionsResponse.parse });
  private readonly activities = httpResource(() => '/api/activities', { parse: ListActivitiesResponse.parse });
  private readonly exercises = loadExerciseLists();

  private readonly sessionsState = computed(() =>
    loadState(this.sessions, this.exercises.active, this.exercises.archived),
  );
  private readonly activitiesState = computed(() => loadState(this.activities));
  // Each list once loaded, else empty.
  private readonly sessionList = computed(() =>
    this.sessionsState() === 'loaded' && this.sessions.hasValue() ? this.sessions.value() : [],
  );
  private readonly activityList = computed(() => (this.activities.hasValue() ? this.activities.value() : []));
  // Until both have answered or failed, so the list never jumps.
  protected readonly loading = computed(
    () => this.sessionsState() === 'loading' || this.activitiesState() === 'loading',
  );
  // With no activities to list instead, failed sessions are the page's error.
  protected readonly failed = computed(
    () => !this.loading() && this.sessionsState() === 'failed' && this.activityList().length === 0,
  );
  // The kind missing from the list, which the notice names.
  protected readonly missing = computed(() => {
    if (this.sessionsState() === 'failed') {
      return 'sessions';
    }
    return this.activitiesState() === 'failed' ? 'activities' : null;
  });

  // Only a user with activities has something to filter, and only a whole list.
  protected readonly hasFilter = computed(() => this.missing() === null && this.activityList().length > 0);
  protected readonly filter = computed(() => (this.hasFilter() ? this.chosenFilter() : 'all'));
  private readonly allEntries = computed(() => historyEntries(this.sessionList(), this.activityList()));
  private readonly entries = computed(() => filterEntries(this.allEntries(), this.filter()));
  // The picked entry is in neither list, whatever the filter: it no longer exists, or its kind failed to load.
  private readonly isUnlisted = computed(() => {
    const id = this.pickedId();
    return id !== null && !this.allEntries().some((entry) => entry.record.id === id);
  });
  protected readonly isGone = computed(() => this.isUnlisted() && this.missing() === null);
  // The picked entry, else (none picked, filtered out, or its kind failed to load) the first listed. None when the
  // picked one no longer exists: another wouldn't be what was asked for.
  protected readonly selected = computed(() => {
    if (this.isGone()) {
      return null;
    }
    const entries = this.entries();
    return entries.find((entry) => entry.record.id === this.pickedId()) ?? entries.at(0) ?? null;
  });
  protected readonly months = computed(() => {
    const format = this.formatIn(this.languages.language());
    return byMonth(this.entries(), format.language).map((month) => ({
      label: month.label,
      rows: month.rows.map(({ entry, tile }) => ({ id: entry.record.id, tile, ...rowView(entry, format) })),
    }));
  });

  // Only the ID: the list is loaded again after every change, which mustn't ask for the session again. Null while an
  // activity is shown, whose card loads it itself.
  private readonly selectedSessionId = computed(() => {
    const selected = this.selected();
    return selected?.kind === 'session' ? selected.record.id : null;
  });
  protected readonly detail = httpResource(
    () => {
      const id = this.selectedSessionId();
      return id ? `/api/sessions/${id}` : undefined;
    },
    { parse: GetSessionResponse.parse },
  );
  // The chosen session as the card shows it, once it has loaded (and not the one chosen before).
  protected readonly detailView = computed(() => {
    const exercises = this.exercises.byId();
    if (!exercises || !this.detail.hasValue() || this.detail.value().id !== this.selectedSessionId()) {
      return null;
    }
    const session = this.detail.value();
    return {
      session,
      exercises,
      subtitle: sessionSubtitle(session, this.formatIn(this.languages.language())),
    };
  });

  constructor() {
    // Runs after a render that changed the list or the shown entry, so the row is in the page by then.
    afterRenderEffect(() => {
      const list = this.list();
      const shownId = this.selected()?.record.id;
      if (list && shownId && shownId === this.entryToReveal) {
        this.entryToReveal = null;
        list.nativeElement.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'center' });
      }
    });
  }

  protected pick(id: string) {
    this.show(id);
  }

  protected showOnly(filter: EntryFilter | null) {
    if (!filter) {
      return;
    }
    this.keepShown();
    this.chosenFilter.set(filter);
  }

  protected retry() {
    this.keepShown();
    for (const resource of [this.sessions, this.exercises.active, this.exercises.archived, this.activities]) {
      if (resource.error()) {
        resource.reload();
      }
    }
  }

  protected openEditor(session: SessionResponse) {
    const exercises = this.exercises.byId();
    if (!exercises) {
      return;
    }
    this.sessionChanges.edit(session, exercises, (change) => this.onSessionChange(session.id, change));
  }

  protected openDelete(session: SessionResponse) {
    this.sessionChanges.delete(session, (change) => this.onSessionChange(session.id, change));
  }

  private onSessionChange(sessionId: string, change: SessionChange) {
    if (change.kind === 'changed') {
      this.onChanged(change.session);
    } else {
      this.onDeleted(sessionId);
    }
  }

  // The session as the API now holds it: shown at once, the list (its counts) loaded again.
  private onChanged(session: SessionResponse) {
    this.pickedId.set(session.id);
    this.detail.set(session);
    this.sessions.reload();
    this.afterHistoryChanged();
  }

  // The next entry in the list is shown, else the one before.
  private onDeleted(sessionId: string) {
    const entries = this.entries();
    const index = entries.findIndex((entry) => entry.record.id === sessionId);
    const rest = entries.filter((entry) => entry.record.id !== sessionId);
    this.show(rest.at(Math.min(Math.max(index, 0), rest.length - 1))?.record.id ?? null);
    this.sessions.set(this.sessionList().filter((session) => session.id !== sessionId));
    this.afterHistoryChanged();
  }

  // Shows the entry at once and names it in the address, in place of the one before, so Back still leaves the page in
  // one step. Null: the latest, with no entry in the address.
  private show(id: string | null) {
    this.entryToReveal = null;
    this.pickedId.set(id);
    void this.router.navigate([], { relativeTo: this.route, queryParams: { entry: id }, replaceUrl: true });
  }

  // The entry on screen counts as picked from now on, so the card doesn't jump to another when the list changes around
  // it: a filter, or the part that failed arriving. One asked for that isn't listed stays asked for: Try again may
  // still bring it.
  private keepShown() {
    if (!this.isUnlisted()) {
      this.pickedId.set(this.selected()?.record.id ?? null);
    }
  }

  // The rotation is worked out from the history: the sidebar's plan follows it. Its failing doesn't matter here: the
  // start page asks for the plan again.
  private afterHistoryChanged() {
    this.activePlans.reload();
  }

  private formatIn(language: string): ExerciseViewFormat {
    return {
      language,
      translate: (key: string, params: Record<string, unknown>) => this.transloco.translate(key, params),
    };
  }
}

// What a list row shows of an entry beside its date: its icon (an activity's sport, a session's dumbbell) and texts.
function rowView({ kind, record }: HistoryEntry, format: ExerciseViewFormat) {
  if (kind === 'activity') {
    const { icon, title, details } = activityView(record, format);
    return { kind, icon, title, details, outsidePlan: false };
  }
  return {
    kind,
    icon: 'dumbbell' as const,
    title: record.routineName,
    details: [sessionStats(record, format)],
    outsidePlan: !record.planName,
  };
}
