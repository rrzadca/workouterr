import { httpResource } from '@angular/common/http';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadDialog } from '@rrzadca/radinf-ui/dialog';
import { RadFormInputRadio, RadFormInputRadioGroup } from '@rrzadca/radinf-ui/form-inputs/form-input-radio';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import {
  type ExerciseResponse,
  ListExercisesResponse,
  ListRoutinesResponse,
  type RoutineResponse,
} from '@workouterr/api-client';
import { isUnreachable } from '../../core/api/request-error';
import { LanguageService } from '../../core/i18n/language';
import { Connectivity } from '../../core/offline/connectivity';
import { pluralKey } from '../../core/utils/plural';
import { SessionPreload } from '../session/services/session-preload';
import { SessionStarter } from '../session/services/session-starter';
import { RoutineEditorDialog, type RoutineEditorDialogData } from './routine-editor-dialog/routine-editor-dialog';
import { SidebarToggle } from '../../layout/sidebar-toggle/sidebar-toggle';

type RoutineView = 'active' | 'archived';

// The routines (project scope, Routines): the active or the archived ones, by name. A row, or "New routine", opens
// the editor in a dialog. The editor names each entry's exercise, so the page also loads every exercise, archived ones
// included (an archived routine may hold one); the picker offers only the active ones.
// An active routine's Start button starts a session of it (`SessionStarter`): this is where any routine is started, the
// start page offering only the plan's suggestion. That has to work without a connection too, so the page then lists the
// active routines of the preload kept on this device, to start but not to edit.
@Component({
  imports: [SidebarToggle, RadButton, RadFormInputRadio, RadFormInputRadioGroup, RadSpinner, TranslocoDirective],
  providers: [SessionStarter],
  selector: 'app-routines',
  templateUrl: './routines.html',
})
export class Routines {
  private readonly dialog = inject(RadDialog);
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);
  private readonly connectivity = inject(Connectivity);
  private readonly preload = inject(SessionPreload);
  protected readonly starter = inject(SessionStarter);

  protected readonly views: readonly RoutineView[] = ['active', 'archived'];

  protected readonly view = signal<RoutineView>('active');

  protected readonly routines = httpResource(
    () => ({ url: '/api/routines', params: { archived: this.view() === 'archived' } }),
    { parse: ListRoutinesResponse.parse },
  );
  private readonly activeExercises = httpResource(() => ({ url: '/api/exercises', params: { archived: false } }), {
    parse: ListExercisesResponse.parse,
  });
  private readonly archivedExercises = httpResource(() => ({ url: '/api/exercises', params: { archived: true } }), {
    parse: ListExercisesResponse.parse,
  });
  // Every exercise by ID, once both lists have arrived.
  private readonly exercises = computed(() => {
    if (!this.activeExercises.hasValue() || !this.archivedExercises.hasValue()) {
      return null;
    }
    return new Map<string, ExerciseResponse>(
      [...this.activeExercises.value(), ...this.archivedExercises.value()].map((exercise) => [exercise.id, exercise]),
    );
  });
  protected readonly loaded = computed(() => this.routines.hasValue() && this.exercises() !== null);
  private readonly errors = computed(() =>
    [this.routines.error(), this.activeExercises.error(), this.archivedExercises.error()].filter((error) => !!error),
  );
  // Without a connection: the active routines this device keeps, by name like the API's. Null while they aren't needed,
  // or when there are none kept.
  protected readonly keptRoutines = computed(() => {
    const kept = this.preload.preload()?.routines;
    return kept && this.view() === 'active' && this.errors().some(isUnreachable) ? [...kept].sort(byName) : null;
  });
  protected readonly listed = computed(() => (this.loaded() ? this.routines.value() : this.keptRoutines()));
  protected readonly failed = computed(() => this.errors().length > 0);

  constructor() {
    // Sessions start from the preload, and the plan's rotation in it moves with every finished session.
    void this.preload.load({ fresh: true });
    // Back online, what couldn't be loaded is asked for again.
    effect(() => {
      if (this.connectivity.online()) {
        untracked(() => this.retry());
      }
    });
  }

  // The radio group's value is untyped; only the two views are offered.
  protected showView(view: unknown) {
    if (view === 'active' || view === 'archived') {
      this.view.set(view);
    }
  }

  protected retry() {
    if (!this.failed()) {
      return;
    }
    void this.preload.load({ fresh: true });
    for (const resource of [this.routines, this.activeExercises, this.archivedExercises]) {
      if (resource.error()) {
        resource.reload();
      }
    }
  }

  // "3 exercises", in the language's plural form.
  protected entryCount(routine: RoutineResponse) {
    const count = routine.entries.length;
    return this.transloco.translate(pluralKey('routines.exerciseCount', count, this.languages.language()), {
      count,
    });
  }

  // The editor for the given routine, or for a new one when it is null.
  protected openEditor(routine: RoutineResponse | null) {
    const exercises = this.exercises();
    if (!exercises) {
      return;
    }
    this.dialog
      .open<RoutineResponse, RoutineEditorDialogData>(RoutineEditorDialog, {
        data: { routine, exercises },
        size: 'lg',
      })
      .closed.subscribe((changed) => {
        if (changed) {
          this.onChanged(changed);
        }
      });
  }

  // The API's answer to a save, archive or restore. It stays in the list (by name, like the API's order) while it
  // belongs to this view; archived from the active list, or restored from the archive, it leaves.
  private onChanged(changed: RoutineResponse) {
    // A session started from now on starts from the change (`SessionStarter` waits for this).
    void this.preload.refresh({ afterChange: true });
    const belongsHere = changed.isArchived === (this.view() === 'archived');
    this.routines.update((routines) => {
      const others = (routines ?? []).filter((routine) => routine.id !== changed.id);
      return belongsHere ? [...others, changed].sort(byName) : others;
    });
  }
}

function byName(first: RoutineResponse, second: RoutineResponse) {
  return first.name.localeCompare(second.name);
}
