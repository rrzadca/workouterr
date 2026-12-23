import { httpResource } from '@angular/common/http';
import { Component, computed, inject } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadCard, RadCardHeader } from '@rrzadca/radinf-ui/card';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import { type ExerciseResponse, ListExercisesResponse, ListPersonalRecordsResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { valueFormatOf } from '../../session/services/session-format';
import { personalRecordRows } from '../records-format';

// Every exercise's best record (project scope, Progress → Personal records), by name, from `GET /api/progress/records`.
// It answers IDs, so the names and how a value is written come from the exercises, archived ones too.
@Component({
  imports: [RadButton, RadCard, RadCardHeader, RadIcon, RadSpinner, TranslocoDirective],
  selector: 'app-records-card',
  templateUrl: './records-card.html',
})
export class RecordsCard {
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);

  private readonly records = httpResource(() => '/api/progress/records', { parse: ListPersonalRecordsResponse.parse });
  private readonly activeExercises = httpResource(() => ({ url: '/api/exercises', params: { archived: false } }), {
    parse: ListExercisesResponse.parse,
  });
  private readonly archivedExercises = httpResource(() => ({ url: '/api/exercises', params: { archived: true } }), {
    parse: ListExercisesResponse.parse,
  });

  protected readonly failed = computed(
    () => !!(this.records.error() || this.activeExercises.error() || this.archivedExercises.error()),
  );
  // Null until the records and both lists have loaded.
  protected readonly rows = computed(() => {
    if (!this.records.hasValue() || !this.activeExercises.hasValue() || !this.archivedExercises.hasValue()) {
      return null;
    }
    const language = this.languages.language();
    return personalRecordRows(
      this.records.value(),
      [...this.activeExercises.value(), ...this.archivedExercises.value()],
      (exercise) => valueFormatOf(exercise, language, this.transloco),
      language,
    ).map((row) => ({ ...row, name: this.nameOf(row.exercise) }));
  });

  protected retry() {
    for (const resource of [this.records, this.activeExercises, this.archivedExercises]) {
      if (resource.error()) {
        resource.reload();
      }
    }
  }

  private nameOf(exercise: ExerciseResponse) {
    return exercise.isArchived ? this.transloco.translate('progress.archived', { name: exercise.name }) : exercise.name;
  }
}
