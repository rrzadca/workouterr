import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadDialog, type RadDialogRef } from '@rrzadca/radinf-ui/dialog';
import type { RoutineResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { pluralKey } from '../../../core/utils/plural';
import { RotationChips, type RotationStep } from '../../plans/rotation-chips/rotation-chips';
import { SessionStarter } from '../../session/services/session-starter';
import { NextTrainingDialog, type NextTrainingDialogData } from '../next-training-dialog/next-training-dialog';

// The active plan's suggestion, as the page works it out: the routine its rotation gives next, and the rotation.
export interface NextTraining {
  readonly planName: string;
  readonly routine: RoutineResponse;
  readonly entryId: string;
  readonly steps: readonly RotationStep[];
}

// The start page's card with the next training in the active plan (docs/design/screens/StartScreen.jsx), to start it
// (`SessionStarter`, which `Home` provides: the page shows why a start failed, under the card), to see what is in it first
// (`NextTrainingDialog`), or to change the plan. The dialog goes with the card: once a session is in progress, or the page
// is left.
@Component({
  imports: [RadButton, RotationChips, TranslocoDirective],
  selector: 'app-next-training-card',
  templateUrl: './next-training-card.html',
})
export class NextTrainingCard {
  private readonly router = inject(Router);
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);
  private readonly dialog = inject(RadDialog);
  private readonly document = inject(DOCUMENT);
  protected readonly starter = inject(SessionStarter);

  private openDialog: Pick<RadDialogRef, 'close'> | null = null;
  // The dialog was closed during a start, when Details is off and can't take the focus.
  private isFocusDue = false;

  readonly suggestion = input.required<NextTraining>();
  // Whether the dialog is open. Nothing is said when the card goes with it open.
  readonly detailsOpenChange = output<boolean>();

  private readonly detailsButton = viewChild.required('detailsButton', { read: ElementRef<HTMLElement> });

  // Start and Details: off without exercises, and while a start is on its way.
  protected readonly isOff = computed(
    () => this.starter.starting() !== null || this.suggestion().routine.entries.length === 0,
  );

  // "3 exercises", in the language's plural form.
  protected readonly entryCount = computed(() => {
    const count = this.suggestion().routine.entries.length;
    return this.transloco.translate(pluralKey('routines.exerciseCount', count, this.languages.language()), { count });
  });

  constructor() {
    afterRenderEffect(() => {
      if (this.starter.starting() !== null || !this.isFocusDue) {
        return;
      }
      this.isFocusDue = false;
      // Unless the user has moved on to something else meanwhile.
      if (this.document.activeElement === this.document.body) {
        this.focusDetails();
      }
    });
    inject(DestroyRef).onDestroy(() => {
      const openDialog = this.openDialog;
      this.openDialog = null;
      openDialog?.close();
    });
  }

  protected openDetails() {
    const { routine, planName } = this.suggestion();
    const dialogRef = this.dialog.open<unknown, NextTrainingDialogData>(NextTrainingDialog, {
      data: { routineId: routine.id, routineName: routine.name, planName, starter: this.starter },
    });
    this.openDialog = dialogRef;
    this.detailsOpenChange.emit(true);
    dialogRef.closed.subscribe(() => {
      // The card went, and closed it.
      if (!this.openDialog) {
        return;
      }
      this.openDialog = null;
      this.detailsOpenChange.emit(false);
      // Set here, not left to the dialog: Safari doesn't focus a tapped button, so the dialog can't know where to return.
      if (this.starter.starting() === null) {
        this.focusDetails();
      } else {
        this.isFocusDue = true;
      }
    });
  }

  protected openPlans() {
    void this.router.navigate(['/plans']);
  }

  private focusDetails() {
    this.detailsButton().nativeElement.querySelector('button')?.focus();
  }
}
