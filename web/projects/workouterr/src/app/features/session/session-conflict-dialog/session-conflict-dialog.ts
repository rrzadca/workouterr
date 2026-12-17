import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RAD_DIALOG_DATA, RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';
import type { SessionResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { lastLoggedAt, loggedSetCount, setCount } from '../services/session-changes';

// Why this device's copy of a session can't be saved as it is (project scope, Non-functional requirements →
// Conflicts). `changedElsewhere`: another device saved the session since (a 409 `STALE_VERSION`, `other` its stored
// version). `anotherInProgress`: a session started on this device while another one was in progress elsewhere (a 409
// `ANOTHER_IN_PROGRESS`, `other` that session). `discardedElsewhere`: another device discarded it (a 404, no `other`).
export type SessionConflictKind = 'changedElsewhere' | 'anotherInProgress' | 'discardedElsewhere';

export interface SessionConflictDialogData {
  readonly kind: SessionConflictKind;
  readonly mine: SessionResponse;
  readonly other: SessionResponse | null;
}

// What the user keeps. `keepMine`: this device's sets: saved over the other version (in progress there), or as a new
// session when the API no longer takes this one (finished or discarded elsewhere); with another session in progress,
// that one is discarded. `takeOther`: the other version (or nothing, once discarded), this device's copy dropped.
// `finishOther`: the other session in progress is finished at its last logged set, and this one kept.
export type SessionConflictChoice = 'keepMine' | 'takeOther' | 'finishOther';

// The `aria-describedby` target the prompt passes when it opens this dialog.
export const sessionConflictDescriptionId = 'session-conflict-description';

// Asks which of two versions of a session to keep, showing both (docs/design/README.md: the 409 dialog, built from
// the existing components). It can't be closed without a choice: logged sets are never discarded without asking.
@Component({
  imports: [NgTemplateOutlet, RadButton, RadDialogFooter, RadDialogTitle, TranslocoDirective],
  selector: 'app-session-conflict-dialog',
  templateUrl: './session-conflict-dialog.html',
})
export class SessionConflictDialog {
  private readonly dialogRef = inject<RadDialogRef<SessionConflictChoice>>(RadDialogRef);
  private readonly languages = inject(LanguageService);

  protected readonly data = inject<SessionConflictDialogData>(RAD_DIALOG_DATA);
  protected readonly descriptionId = sessionConflictDescriptionId;
  // The texts follow the case: a changed session the other device finished can only be kept as a new one.
  protected readonly variant = computed(() =>
    this.data.kind === 'changedElsewhere' && this.data.other?.finishedAt ? 'finishedElsewhere' : this.data.kind,
  );
  // Only a session with a logged set is finished; an empty one is discarded.
  protected readonly canFinishOther = computed(() => !!this.data.other && lastLoggedAt(this.data.other) !== null);
  protected readonly mine = computed(() => this.summaryOf(this.data.mine));
  protected readonly other = computed(() => (this.data.other ? this.summaryOf(this.data.other) : null));

  protected choose(choice: SessionConflictChoice) {
    this.dialogRef.close(choice);
  }

  private summaryOf(session: SessionResponse) {
    const format = new Intl.DateTimeFormat(this.languages.language(), { dateStyle: 'medium', timeStyle: 'short' });
    return {
      routineName: session.routineName,
      startedAt: format.format(new Date(session.startedAt)),
      finishedAt: session.finishedAt ? format.format(new Date(session.finishedAt)) : null,
      logged: loggedSetCount(session.exercises),
      total: setCount(session.exercises),
    };
  }
}
