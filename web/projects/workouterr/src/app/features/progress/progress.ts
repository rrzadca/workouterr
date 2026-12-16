import { httpResource } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadCard, RadCardHeader } from '@rrzadca/radinf-ui/card';
import { RadFormInputRadio, RadFormInputRadioGroup } from '@rrzadca/radinf-ui/form-inputs/form-input-radio';
import { RadFormInputSelect } from '@rrzadca/radinf-ui/form-inputs/form-input-select';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import { GetExerciseProgressResponse, ListExercisesResponse, type ExerciseResponse } from '@workouterr/api-client';
import { LanguageService } from '../../core/i18n/language';
import { SidebarToggle } from '../../layout/sidebar-toggle/sidebar-toggle';
import type { ValueFormat } from '../session/session-format';
import { ProgressChart } from './progress-chart';
import { chartBars, type ChartMode } from './progress-format';

// Per-exercise progress (project scope, Progress; docs/design/screens/ProgressScreen.jsx): the chosen exercise's
// chart over every finished session, across all routines, from `GET /api/progress/exercises/{id}`. The picker offers
// the exercises used in a session, archived ones too, by name. Tapping a bar shows its session under the chart, the
// latest until then. Online only. The records cards come with plan task 52.
@Component({
  imports: [
    ProgressChart,
    RadButton,
    RadCard,
    RadCardHeader,
    RadFormInputRadio,
    RadFormInputRadioGroup,
    RadFormInputSelect,
    RadSpinner,
    SidebarToggle,
    TranslocoDirective,
  ],
  selector: 'app-progress',
  templateUrl: './progress.html',
})
export class Progress {
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);

  protected readonly modes: readonly ChartMode[] = ['top', 'volume'];

  // The exercise picked in the select; until then the first one.
  private readonly pickedExerciseId = signal<string | null>(null);
  protected readonly mode = signal<ChartMode>('top');
  // The bar tapped; until then (or once it leaves the chart) the latest.
  private readonly chosenSessionId = signal<string | null>(null);

  private readonly activeExercises = httpResource(() => ({ url: '/api/exercises', params: { archived: false } }), {
    parse: ListExercisesResponse.parse,
  });
  private readonly archivedExercises = httpResource(() => ({ url: '/api/exercises', params: { archived: true } }), {
    parse: ListExercisesResponse.parse,
  });
  // Only an exercise used in a session can have a chart.
  protected readonly exercises = computed(() => {
    if (!this.activeExercises.hasValue() || !this.archivedExercises.hasValue()) {
      return null;
    }
    const language = this.languages.language();
    return [...this.activeExercises.value(), ...this.archivedExercises.value()]
      .filter((exercise) => exercise.isUsed)
      .sort((first, second) => first.name.localeCompare(second.name, language));
  });
  protected readonly exercise = computed(() => {
    const exercises = this.exercises() ?? [];
    return exercises.find((exercise) => exercise.id === this.pickedExerciseId()) ?? exercises.at(0) ?? null;
  });
  private readonly exerciseId = computed(() => this.exercise()?.id ?? null);
  protected readonly progress = httpResource(
    () => {
      const id = this.exerciseId();
      return id ? `/api/progress/exercises/${id}` : undefined;
    },
    { parse: GetExerciseProgressResponse.parse },
  );

  protected readonly exerciseOptions = computed(() =>
    (this.exercises() ?? []).map((exercise) => ({
      value: exercise.id,
      label: exercise.isArchived
        ? this.transloco.translate('progress.archived', { name: exercise.name })
        : exercise.name,
    })),
  );
  protected readonly loaded = computed(() => this.exercises() !== null);
  protected readonly failed = computed(() => !!(this.activeExercises.error() || this.archivedExercises.error()));
  // The chosen exercise's chart, once its points have loaded (and not the ones of the exercise before).
  protected readonly chart = computed(() => {
    const exercise = this.exercise();
    if (!exercise || !this.progress.hasValue() || this.progress.value().exerciseId !== exercise.id) {
      return null;
    }
    const mode = exercise.metrics === 'WEIGHT_REPS' ? this.mode() : 'top';
    const bars = chartBars(this.progress.value(), mode, this.formatFor(exercise));
    const chosen = bars.find((bar) => bar.sessionId === this.chosenSessionId()) ?? bars.at(-1) ?? null;
    return {
      exercise,
      bars,
      chosen,
      isLatest: chosen === bars.at(-1),
      subtitle: exercise.metrics !== 'WEIGHT_REPS' ? 'best' : mode,
    };
  });

  protected pickExercise(id: string | null) {
    if (id === null) {
      return;
    }
    this.pickedExerciseId.set(id);
    this.mode.set('top');
    this.chosenSessionId.set(null);
  }

  protected showMode(mode: ChartMode | null) {
    if (mode !== null) {
      this.mode.set(mode);
    }
  }

  protected chooseSession(id: string) {
    this.chosenSessionId.set(id);
  }

  protected retry() {
    for (const resource of [this.activeExercises, this.archivedExercises]) {
      if (resource.error()) {
        resource.reload();
      }
    }
  }

  private formatFor(exercise: ExerciseResponse): ValueFormat {
    return {
      metrics: exercise.metrics,
      perSide: exercise.perSide,
      language: this.languages.language(),
      translate: (key, params) => this.transloco.translate(key, params),
    };
  }
}
