import { httpResource } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadBadge } from '@rrzadca/radinf-ui/badge';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadDialog } from '@rrzadca/radinf-ui/dialog';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import { RadToast } from '@rrzadca/radinf-ui/toast';
import {
  GetSessionResponse,
  ListExercisesResponse,
  ListSessionsResponse,
  type ExerciseResponse,
  type SessionResponse,
  type SessionSummaryResponse,
} from '@workouterr/api-client';
import { LanguageService } from '../../core/i18n/language';
import { SidebarToggle } from '../../layout/sidebar-toggle/sidebar-toggle';
import { ActivePlanService } from '../plans/active-plan';
import { SessionPreload } from '../session/services/session-preload';
import {
  DeleteSessionDialog,
  deleteSessionDescriptionId,
  type DeleteSessionDialogData,
  type DeleteSessionResult,
} from './delete-session-dialog/delete-session-dialog';
import { byMonth, dayTile, exerciseView, markBadges, sessionDate, sessionStats } from './history-format';
import {
  SessionEditorDialog,
  sessionEditorDescriptionId,
  type SessionEditorDialogData,
  type SessionEditorResult,
} from './session-editor-dialog/session-editor-dialog';

// Past sessions (project scope, Session tracking → Session history; docs/design/screens/HistoryScreen.jsx): the
// finished sessions by month beside the chosen one's exercises, targets, logged sets, marks and notes. "Edit" and
// "Delete" open dialogs that save through the live session's PUT and DELETE with the shown version. Online only; every
// change refreshes the offline preload (the next session's prefill) and the active plan (its rotation). The page loads
// every exercise, archived ones too, for each one's metrics and steps.
@Component({
  imports: [RadBadge, RadButton, RadIcon, RadSpinner, SidebarToggle, TranslocoDirective],
  selector: 'app-history',
  templateUrl: './history.html',
})
export class History {
  private readonly dialog = inject(RadDialog);
  private readonly toast = inject(RadToast);
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);
  private readonly preload = inject(SessionPreload);
  private readonly activePlans = inject(ActivePlanService);

  protected readonly markBadges = markBadges;

  // The session picked in the list; until then (or once it leaves the list) the latest.
  private readonly pickedId = signal<string | null>(null);

  protected readonly sessions = httpResource(() => '/api/sessions', { parse: ListSessionsResponse.parse });
  // The list once loaded, else empty.
  private readonly sessionList = computed(() => (this.sessions.hasValue() ? this.sessions.value() : []));
  private readonly activeExercises = httpResource(() => ({ url: '/api/exercises', params: { archived: false } }), {
    parse: ListExercisesResponse.parse,
  });
  private readonly archivedExercises = httpResource(() => ({ url: '/api/exercises', params: { archived: true } }), {
    parse: ListExercisesResponse.parse,
  });
  private readonly exercises = computed(() => {
    if (!this.activeExercises.hasValue() || !this.archivedExercises.hasValue()) {
      return null;
    }
    return new Map<string, ExerciseResponse>(
      [...this.activeExercises.value(), ...this.archivedExercises.value()].map((exercise) => [exercise.id, exercise]),
    );
  });
  protected readonly selected = computed(() => {
    const sessions = this.sessionList();
    return sessions.find((session) => session.id === this.pickedId()) ?? sessions.at(0) ?? null;
  });
  // Only the ID: the list is loaded again after every change, which mustn't ask for the session again.
  private readonly selectedId = computed(() => this.selected()?.id ?? null);
  protected readonly detail = httpResource(
    () => {
      const id = this.selectedId();
      return id ? `/api/sessions/${id}` : undefined;
    },
    { parse: GetSessionResponse.parse },
  );

  protected readonly loaded = computed(() => this.sessions.hasValue() && this.exercises() !== null);
  protected readonly failed = computed(
    () => !!(this.sessions.error() || this.activeExercises.error() || this.archivedExercises.error()),
  );
  protected readonly months = computed(() =>
    byMonth(this.sessionList(), this.languages.language()).map((month) => ({
      label: month.label,
      sessions: month.sessions.map((session) => ({ session, ...this.rowOf(session) })),
    })),
  );
  // The chosen session as the card shows it, once it has loaded (and not the one chosen before).
  protected readonly detailView = computed(() => {
    const exercises = this.exercises();
    if (!exercises || !this.detail.hasValue() || this.detail.value().id !== this.selectedId()) {
      return null;
    }
    const session = this.detail.value();
    const language = this.languages.language();
    const format = this.formatIn(language);
    return {
      session,
      subtitle: this.transloco.translate('history.startedAt', {
        date: sessionDate(session, language, { dateStyle: 'full' }),
        time: sessionDate(session, language, { timeStyle: 'short' }),
        timeZone: session.timeZone,
      }),
      exercises: session.exercises.map((exercise) =>
        exerciseView(exercise, exercises.get(exercise.exerciseId), format),
      ),
    };
  });

  protected pick(session: SessionSummaryResponse) {
    this.pickedId.set(session.id);
  }

  protected retry() {
    for (const resource of [this.sessions, this.activeExercises, this.archivedExercises]) {
      if (resource.error()) {
        resource.reload();
      }
    }
  }

  protected openEditor(session: SessionResponse) {
    const exercises = this.exercises();
    if (!exercises) {
      return;
    }
    this.dialog
      .open<SessionEditorResult, SessionEditorDialogData>(SessionEditorDialog, {
        data: { session, exercises },
        size: 'lg',
        ariaDescribedby: sessionEditorDescriptionId,
      })
      .closed.subscribe((result) => {
        if (result?.kind === 'saved') {
          this.toast.show(this.transloco.translate('history.editor.saved'), { variant: 'success' });
          this.onChanged(result.session);
        } else if (result?.kind === 'other') {
          this.onChanged(result.session);
        } else if (result?.kind === 'deletedElsewhere') {
          this.toast.show(this.transloco.translate('history.deletedElsewhere'), { variant: 'warning' });
          this.onDeleted(session.id);
        }
      });
  }

  protected openDelete(session: SessionResponse) {
    this.dialog
      .open<DeleteSessionResult, DeleteSessionDialogData>(DeleteSessionDialog, {
        data: { session, date: sessionDate(session, this.languages.language(), { dateStyle: 'medium' }) },
        role: 'alertdialog',
        size: 'sm',
        ariaDescribedby: deleteSessionDescriptionId,
      })
      .closed.subscribe((result) => {
        if (result?.kind === 'deleted') {
          this.toast.show(this.transloco.translate('history.deleteDialog.deleted'), { variant: 'neutral' });
          this.onDeleted(session.id);
        } else if (result?.kind === 'other') {
          this.toast.show(this.transloco.translate('history.deleteDialog.errors.conflict'), { variant: 'warning' });
          this.onChanged(result.session);
        }
      });
  }

  // The session as the API now holds it: shown at once, the list (its counts) loaded again.
  private onChanged(session: SessionResponse) {
    this.detail.set(session);
    this.sessions.reload();
    this.afterHistoryChanged();
  }

  // The next session in the list is shown, else the one before.
  private onDeleted(sessionId: string) {
    const sessions = this.sessionList();
    const index = sessions.findIndex((session) => session.id === sessionId);
    const rest = sessions.filter((session) => session.id !== sessionId);
    this.pickedId.set(rest.at(Math.min(Math.max(index, 0), rest.length - 1))?.id ?? null);
    this.sessions.set(rest);
    this.afterHistoryChanged();
  }

  // The prefill and the rotation are worked out from the history: the device's copies follow it. Neither failing
  // matters here: the preload is asked again on the start page, the plan with it.
  private afterHistoryChanged() {
    void this.preload.refresh({ afterChange: true });
    this.activePlans.reload();
  }

  private rowOf(session: SessionSummaryResponse) {
    const language = this.languages.language();
    return {
      tile: dayTile(session.startedAt, session.timeZone, language),
      stats: sessionStats(session, this.formatIn(language)),
    };
  }

  private formatIn(language: string) {
    return {
      language,
      translate: (key: string, params: Record<string, unknown>) => this.transloco.translate(key, params),
    };
  }
}
