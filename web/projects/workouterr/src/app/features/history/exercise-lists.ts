import { httpResource } from '@angular/common/http';
import { computed } from '@angular/core';
import { ListExercisesResponse, type ExerciseResponse } from '@workouterr/api-client';

// Every exercise, archived ones too: a past session's values need each one's metrics and steps. Call it in an injection
// context (a field initializer). `byId` is null until both lists have loaded. Nothing is asked for unless `needed`.
export function loadExerciseLists(needed: () => boolean = () => true) {
  const listOf = (archived: boolean) =>
    httpResource(() => (needed() ? { url: '/api/exercises', params: { archived } } : undefined), {
      parse: ListExercisesResponse.parse,
    });
  const active = listOf(false);
  const archived = listOf(true);
  const byId = computed(() =>
    active.hasValue() && archived.hasValue()
      ? new Map<string, ExerciseResponse>(
          [...active.value(), ...archived.value()].map((exercise) => [exercise.id, exercise]),
        )
      : null,
  );
  return { active, archived, byId };
}
