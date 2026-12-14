import { Component, computed, inject, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RAD_DIALOG_DATA, RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';
import { RadFormInputText } from '@rrzadca/radinf-ui/form-inputs/form-input-text';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import type { StravaExerciseFamilyResponse } from '@workouterr/api-client';
import type { StravaExerciseChoice } from './strava-exercise-types';

export interface StravaExercisePickerDialogData {
  readonly families: readonly StravaExerciseFamilyResponse[];
  // The exercise's current type, marked in the list.
  readonly selectedType: string | null;
}

// Stand-in for a searchable select with option groups (rrzadca/radinf-ui#44): picks one of Strava's exercise types,
// listed under their families. The search matches a type's label or its family's name, so "squat" lists the whole
// Squat family. Closes with the type tapped, or with nothing on Cancel, Escape or the backdrop.
@Component({
  imports: [RadButton, RadDialogFooter, RadDialogTitle, RadFormInputText, RadIcon, TranslocoDirective],
  selector: 'app-strava-exercise-picker-dialog',
  templateUrl: './strava-exercise-picker-dialog.html',
})
export class StravaExercisePickerDialog {
  private readonly dialogRef = inject<RadDialogRef<StravaExerciseChoice>>(RadDialogRef);

  protected readonly data = inject<StravaExercisePickerDialogData>(RAD_DIALOG_DATA);

  protected readonly search = signal('');
  // The families with a match, each with only its matching types.
  protected readonly shownFamilies = computed(() => {
    const search = searchable(this.search().trim());
    return this.data.families
      .map((family) =>
        searchable(family.name).includes(search)
          ? family
          : { ...family, types: family.types.filter((type) => searchable(type.label).includes(search)) },
      )
      .filter((family) => family.types.length > 0);
  });

  protected pick(choice: StravaExerciseChoice) {
    this.dialogRef.close(choice);
  }

  protected cancel() {
    this.dialogRef.close();
  }
}

// Lower case without accents, so "Bench" finds "bench" (the labels are English, but the search may be typed on a
// Polish keyboard).
function searchable(text: string) {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase();
}
