import { httpResource, HttpStatusCode } from '@angular/common/http';
import { Component, computed, effect, inject } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadBadge } from '@rrzadca/radinf-ui/badge';
import { RadButton } from '@rrzadca/radinf-ui/button';
import {
  RAD_DIALOG_DATA,
  type RadDialog,
  RadDialogFooter,
  RadDialogRef,
  RadDialogTitle,
} from '@rrzadca/radinf-ui/dialog';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import { type ActivityDetailsResponse, GetActivityResponse, GetSessionResponse } from '@workouterr/api-client';
import { loadState } from '../../../core/api/load-state';
import { isStatus } from '../../../core/api/request-error';
import { LanguageService } from '../../../core/i18n/language';
import { ActivityRecording } from '../../activities/activity-recording/activity-recording';
import { ActivityDetails } from '../activity-details/activity-details';
import { EntryChangesDialogs, type SessionChange } from '../entry-changes-dialogs';
import { loadExerciseLists } from '../exercise-lists';
import { formatWeightLifted, sessionSubtitle } from '../history-format';
import { SessionDetails } from '../session-details/session-details';

// The session or activity to show; its name is the dialog's title while the rest loads.
export interface EntryToShow {
  readonly kind: 'session' | 'activity';
  readonly id: string;
  readonly title: string;
  // Known from the list, as the dialog's size is chosen before the details have loaded. False for a session.
  readonly hasRecording: boolean;
}

// What the page under the dialog has to know: the session was changed, the entry was deleted, or it was already gone when the
// dialog asked for it.
export type EntryDetailsChange = 'changed' | 'deleted' | 'notFound';

export interface EntryDetailsDialogData {
  readonly entry: EntryToShow;
  // Called while the dialog is open, so the page can follow under it.
  readonly onChange: (change: EntryDetailsChange) => void;
}

// Opens the details, for every page that lists entries. Wider for an activity with a recording, whose map and charts need the
// room: `styles/rad-theme.css` has the width. One that arrives after the list was loaded shows them in the usual size.
export function openEntryDetails(dialog: RadDialog, data: EntryDetailsDialogData) {
  return dialog.open<unknown, EntryDetailsDialogData>(EntryDetailsDialog, {
    data,
    size: data.entry.hasRecording ? 'lg' : 'md',
  });
}

// A finished session's or a stored activity's details over the page it was tapped on (project scope, Session tracking →
// the week card). It loads the entry itself, and an activity's recording after it, in its place
// under the values. A session has Edit and Delete, an activity only Delete; their dialogs
// open over this one. The title and the buttons stay in place while what is between them scrolls: the dialog's own
// box never does, as this fits in it.
@Component({
  imports: [
    ActivityDetails,
    ActivityRecording,
    RadBadge,
    RadButton,
    RadDialogFooter,
    RadDialogTitle,
    RadSpinner,
    SessionDetails,
    TranslocoDirective,
  ],
  // At most as high as the dialog's box may be, less its padding and border (radinf-ui's `rad-dialog-container`). With a
  // recording always that high: the box is centred, so the values would jump when the charts come and make it grow.
  // `with-recording` also gives the box its width (`styles/rad-theme.css`).
  host: {
    '[class.h-dvh]': 'hasRecording',
    '[class.with-recording]': 'hasRecording',
    class: 'flex max-h-[calc(100dvh-2*var(--rad-space-4)-2*var(--rad-space-6)-2px)] flex-col',
  },
  providers: [EntryChangesDialogs],
  selector: 'app-entry-details-dialog',
  templateUrl: './entry-details-dialog.html',
})
export class EntryDetailsDialog {
  private readonly dialogRef = inject(RadDialogRef);
  private readonly entryChanges = inject(EntryChangesDialogs);
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);

  private readonly data = inject<EntryDetailsDialogData>(RAD_DIALOG_DATA);
  protected readonly isSession = this.data.entry.kind === 'session';
  protected readonly hasRecording = this.data.entry.hasRecording;

  private readonly session = httpResource(() => (this.isSession ? `/api/sessions/${this.data.entry.id}` : undefined), {
    parse: GetSessionResponse.parse,
  });
  private readonly exercises = loadExerciseLists(() => this.isSession);
  private readonly activity = httpResource(
    () => (this.isSession ? undefined : `/api/activities/${this.data.entry.id}`),
    { parse: GetActivityResponse.parse },
  );
  private readonly requests = this.isSession
    ? [this.session, this.exercises.active, this.exercises.archived]
    : [this.activity];

  // Deleted on another device, or removed by a sync or a new import, since the page listed it.
  protected readonly isGone = computed(() =>
    isStatus((this.isSession ? this.session : this.activity).error(), HttpStatusCode.NotFound),
  );
  protected readonly failed = computed(() => loadState(...this.requests) === 'failed');
  // (A resource's value can't be read while it is in error: `hasValue` first.)
  protected readonly loadedSession = computed(() => {
    const exercises = this.exercises.byId();
    if (!exercises || !this.session.hasValue()) {
      return null;
    }
    const session = this.session.value();
    const format = {
      language: this.languages.language(),
      translate: (key: string, params: Record<string, unknown>) => this.transloco.translate(key, params),
    };
    return {
      session,
      exercises,
      subtitle: sessionSubtitle(session, format),
      weightLifted: formatWeightLifted(session, format),
    };
  });
  protected readonly loadedActivity = computed(() => (this.activity.hasValue() ? this.activity.value() : null));
  protected readonly title = computed(
    () => this.loadedSession()?.session.routineName ?? this.loadedActivity()?.name ?? this.data.entry.title,
  );

  constructor() {
    effect(() => {
      if (this.isGone()) {
        this.data.onChange('notFound');
      }
    });
  }

  protected close() {
    this.dialogRef.close();
  }

  protected retry() {
    for (const request of this.requests) {
      if (request.error()) {
        request.reload();
      }
    }
  }

  protected editSession({ session, exercises }: NonNullable<ReturnType<typeof this.loadedSession>>) {
    this.entryChanges.editSession(session, exercises, (change) => this.onSessionChange(change));
  }

  protected deleteSession({ session }: NonNullable<ReturnType<typeof this.loadedSession>>) {
    this.entryChanges.deleteSession(session, (change) => this.onSessionChange(change));
  }

  protected deleteActivity(activity: ActivityDetailsResponse) {
    this.entryChanges.deleteActivity(activity, () => {
      this.data.onChange('deleted');
      this.close();
    });
  }

  private onSessionChange(change: SessionChange) {
    this.data.onChange(change.kind);
    if (change.kind === 'changed') {
      this.session.set(change.session);
    } else {
      this.close();
    }
  }
}
