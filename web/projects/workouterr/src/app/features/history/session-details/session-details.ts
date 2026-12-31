import { Component, computed, inject, input } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadBadge } from '@rrzadca/radinf-ui/badge';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import type { ExerciseResponse, SessionResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { exerciseView, markBadges } from '../history-format';

// What was done in a finished session: each exercise with its target, logged sets, mark and note. It loads nothing. An
// attribute on the box that holds it, whose own content (a title, buttons) stays above: the history's card and the
// details dialog each have their own.
@Component({
  host: { class: 'flex min-w-0 flex-col gap-4' },
  imports: [RadBadge, RadIcon, TranslocoDirective],
  // On the caller's own box, which the exercises then stand in directly.
  // eslint-disable-next-line @angular-eslint/component-selector
  selector: '[app-session-details]',
  templateUrl: './session-details.html',
})
export class SessionDetails {
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);

  protected readonly markBadges = markBadges;

  readonly session = input.required<SessionResponse>();
  // Every exercise, archived ones too, for each one's metrics and steps.
  readonly exercises = input.required<ReadonlyMap<string, ExerciseResponse>>();

  protected readonly exerciseViews = computed(() => {
    const exercises = this.exercises();
    const format = {
      language: this.languages.language(),
      translate: (key: string, params: Record<string, unknown>) => this.transloco.translate(key, params),
    };
    return this.session().exercises.map((exercise) =>
      exerciseView(exercise, exercises.get(exercise.exerciseId), format),
    );
  });
}
