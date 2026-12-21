import type { TranslocoService } from '@jsverse/transloco';
import type { ExerciseResponse } from '@workouterr/api-client';
import { formatDecimal, formatSeconds } from '../../core/utils/format';

// The step the +/- buttons use, as the lists show it: `2.5 kg`, `1 rep`, `45 s`, `2.5 kg · 15 s`.
export function exerciseStepLabel(exercise: ExerciseResponse, transloco: TranslocoService, language: string) {
  switch (exercise.metrics) {
    case 'WEIGHT_REPS':
      return transloco.translate('exercises.weightStepValue', {
        step: formatDecimal(exercise.weightStep ?? 0, language),
      });
    case 'TIME':
      return formatSeconds(exercise.timeStepSeconds ?? 0);
    case 'REPS':
      return transloco.translate('exercises.repsStepValue');
    case 'WEIGHT_TIME': {
      const weightStep = transloco.translate('exercises.weightStepValue', {
        step: formatDecimal(exercise.weightStep ?? 0, language),
      });
      return `${weightStep} · ${formatSeconds(exercise.timeStepSeconds ?? 0)}`;
    }
  }
}
