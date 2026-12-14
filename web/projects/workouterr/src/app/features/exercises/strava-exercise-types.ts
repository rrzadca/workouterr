import { httpResource } from '@angular/common/http';
import { computed, Injectable } from '@angular/core';
import {
  ListStravaExerciseTypesResponse,
  type StravaExerciseFamilyResponse,
  type StravaExerciseTypeResponse,
} from '@workouterr/api-client';

// A Strava exercise type with the family it belongs to, whose defaults fill a new exercise.
export interface StravaExerciseChoice {
  readonly family: StravaExerciseFamilyResponse;
  readonly type: StravaExerciseTypeResponse;
}

// Strava's exercise types, grouped by family (project scope, Strava → Exercise link). The list only changes with the
// API, so it is asked for once per page load, when the exercise editor first needs it.
@Injectable({ providedIn: 'root' })
export class StravaExerciseTypes {
  readonly families = httpResource(() => '/api/strava/exercise-types', {
    parse: ListStravaExerciseTypesResponse.parse,
  });

  private readonly choicesByType = computed(() => {
    const choices = new Map<string, StravaExerciseChoice>();
    for (const family of this.families.hasValue() ? this.families.value() : []) {
      for (const type of family.types) {
        choices.set(type.type, { family, type });
      }
    }
    return choices;
  });

  // The type's label and family, or undefined while the list loads (or for a type it doesn't have).
  find(type: string) {
    return this.choicesByType().get(type);
  }

  // Asks again after a failure, so a dropped connection doesn't leave the picker unusable until a reload.
  retryIfFailed() {
    if (this.families.status() === 'error') {
      this.families.reload();
    }
  }
}
