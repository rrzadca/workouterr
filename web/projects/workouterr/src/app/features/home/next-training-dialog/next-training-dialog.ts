import { httpResource } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RAD_DIALOG_DATA, RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import { GetSessionStartResponse, ListExercisesResponse, type SessionStartEntryResponse } from '@workouterr/api-client';
import { addDecimals, multiplyDecimal } from '@workouterr/domain';
import { loadState } from '../../../core/api/load-state';
import { LanguageService } from '../../../core/i18n/language';
import { formatDecimal } from '../../../core/utils/format';
import { pluralKey } from '../../../core/utils/plural';
import { hasValues, targetOf } from '../../session/services/session-changes';
import { formatTarget, valueFormatOf } from '../../session/services/session-format';
import type { SessionStarter } from '../../session/services/session-starter';

export interface NextTrainingDialogData {
  readonly routineId: string;
  // The dialog's title, there while the rest loads.
  readonly routineName: string;
  readonly planName: string;
  // The start page's own, so there is one start at a time, whichever button it came from.
  readonly starter: SessionStarter;
}

// The next training in the active plan before it is started (project scope, Session tracking → the start page): its
// exercises with the targets the session would start with, as the API works them out, and their planned weight. Looking
// saves nothing. It asks for everything itself, each time it opens, as the targets move with every session. A start that
// succeeds, or finds a session from another device, takes the card away, and the card closes this dialog.
// The title and the buttons stay in place while what is between them scrolls, as in `EntryDetailsDialog`.
@Component({
  // As high as the dialog's box may be, less its padding and border (radinf-ui's `rad-dialog-container`).
  host: {
    class: 'flex max-h-[calc(100dvh-2*var(--rad-space-4)-2*var(--rad-space-6)-2px)] flex-col',
  },
  imports: [RadButton, RadDialogFooter, RadDialogTitle, RadSpinner, TranslocoDirective],
  selector: 'app-next-training-dialog',
  templateUrl: './next-training-dialog.html',
})
export class NextTrainingDialog {
  private readonly dialogRef = inject(RadDialogRef);
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);

  protected readonly data = inject<NextTrainingDialogData>(RAD_DIALOG_DATA);

  private readonly startData = httpResource(() => `/api/sessions/start/${this.data.routineId}`, {
    parse: GetSessionStartResponse.parse,
  });
  // For "per side", which the start data doesn't have. An active routine never holds an archived exercise.
  private readonly exercises = httpResource(() => ({ url: '/api/exercises', params: { archived: false } }), {
    parse: ListExercisesResponse.parse,
  });
  protected readonly load = computed(() => loadState(this.startData, this.exercises));
  // Null until both have loaded. (A resource's value can't be read while it is in error: `hasValue` first.)
  protected readonly training = computed(() => {
    if (!this.startData.hasValue() || !this.exercises.hasValue()) {
      return null;
    }
    const { entries } = this.startData.value();
    const perSide = new Set(this.exercises.value().flatMap((exercise) => (exercise.perSide ? [exercise.id] : [])));
    const weight = plannedWeight(entries);
    return {
      plannedWeight: weight > 0 ? formatDecimal(weight, this.languages.language()) : null,
      entries: entries.map((entry) => ({
        id: entry.routineEntryId,
        name: entry.exerciseName,
        ...this.describeTarget(entry, perSide.has(entry.exerciseId)),
      })),
    };
  });
  // Whether Start was tapped here: a failure from before the dialog opened stays the card's.
  private readonly startTried = signal(false);
  protected readonly startError = computed(() => (this.startTried() ? this.data.starter.startError() : null));

  protected start() {
    this.startTried.set(true);
    void this.data.starter.start(this.data.routineId);
  }

  protected retry() {
    for (const request of [this.startData, this.exercises]) {
      if (request.error()) {
        request.reload();
      }
    }
  }

  protected close() {
    this.dialogRef.close();
  }

  // `3 × 10 @ 40 kg`; without a target yet, the number of sets alone.
  private describeTarget(entry: SessionStartEntryResponse, perSide: boolean) {
    const language = this.languages.language();
    const target = targetOf(entry);
    if (hasValues(target, entry.metrics)) {
      const format = valueFormatOf({ metrics: entry.metrics, perSide }, language, this.transloco);
      return { hasTarget: true, target: formatTarget(entry.sets, target, format) };
    }
    const sets = this.transloco.translate(pluralKey('home.nextTraining.sets', entry.sets, language), {
      count: entry.sets,
    });
    return { hasTarget: false, target: this.transloco.translate('home.nextTraining.noTarget', { sets }) };
  }
}

// Σ sets × weight × reps, exactly, over the exercises with both and a target, as "Weight lifted" counts a session's sets.
function plannedWeight(entries: readonly SessionStartEntryResponse[]) {
  return entries
    .filter((entry) => entry.metrics === 'WEIGHT_REPS')
    .map((entry) => multiplyDecimal(entry.targetWeight ?? 0, entry.sets * (entry.targetReps ?? 0)))
    .reduce(addDecimals, 0);
}
