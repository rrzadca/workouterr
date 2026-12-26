import { NgTemplateOutlet } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  effect,
  type ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadBadge } from '@rrzadca/radinf-ui/badge';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadDialog } from '@rrzadca/radinf-ui/dialog';
import { RadFormInputSelect } from '@rrzadca/radinf-ui/form-inputs/form-input-select';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import {
  type ExerciseResponse,
  ListExercisesResponse,
  type MuscleGroup,
  type PreviousNumbersResponse,
  type SessionExerciseResponse,
} from '@workouterr/api-client';
import { firstValueFrom } from 'rxjs';
import { LanguageService } from '../../core/i18n/language';
import { requestErrorKind, type RequestErrorKind } from '../../core/api/request-error';
import {
  ExercisePickerDialog,
  type ExercisePickerDialogData,
} from '../exercises/exercise-picker-dialog/exercise-picker-dialog';
import { DiscardSessionDialog, discardSessionDescriptionId } from './discard-session-dialog/discard-session-dialog';
import {
  FinishSessionDialog,
  finishSessionDescriptionId,
  type FinishSessionDialogData,
  type FinishSessionDialogResult,
} from './finish-session-dialog/finish-session-dialog';
import { LiveSession } from './services/live-session';
import {
  NoteAndMarkDialog,
  noteAndMarkDescriptionId,
  type NoteAndMarkDialogData,
} from './note-and-mark-dialog/note-and-mark-dialog';
import { RestEndDialog, restEndDescriptionId, type RestEndDialogData } from './rest-end-dialog/rest-end-dialog';
import { RestTimer } from './services/rest-timer';
import { RestTimerCard } from './rest-timer-card/rest-timer-card';
import { ScreenWakeLock } from './services/screen-wake-lock';
import { canAddExercise, isSkipped, loggedSetCount, nextSet } from './services/session-changes';
import { SessionExercise } from './session-exercise/session-exercise';
import { formatClock, formatSet, valueFormatOf } from './services/session-format';
import { PageLayout } from '../../layout/page-layout/page-layout';

// The live session (project scope, Session tracking; docs/design/screens/SessionScreen.jsx): one exercise's card at a
// time, and beside it how far each one is. The card shown is the opened one: on load the exercise holding the next set
// to log, then whichever the user opens from the exercise list (a tappable list beside the card in landscape, a
// select above it in portrait and on a phone held sideways) or with previous / next (above the card, or under the
// list in landscape, with "Add exercise"). It is kept by position, since a swap gives the exercise a new ID in the
// same place; logging a set never moves it, closing the rest's end dialog opens the exercise of the set it names, closing
// the note and mark dialog (which comes up when an exercise's last set to log is logged) opens the exercise of the
// next set, and an added exercise opens at once. The session comes from `LiveSession` (just started, or the one in
// progress after a reload); without one the start page shows instead. Every exercise is loaded, archived ones
// included, for each one's metrics and steps. The rest timer sits above the progress list (above the card when they
// are stacked), and `RestEndDialog` opens when a rest ends. The header shows the elapsed time (not on a phone) and
// the way out: discard (asked first) or finish (`FinishSessionDialog`, which also comes up by itself when the session
// looks forgotten, and as the session's summary once its last set is logged). Swaps and extra exercises are picked from the active exercises.
@Component({
  imports: [
    NgTemplateOutlet,
    PageLayout,
    RadBadge,
    RadButton,
    RadFormInputSelect,
    RadIcon,
    RadSpinner,
    RestTimerCard,
    SessionExercise,
    TranslocoDirective,
  ],
  selector: 'app-session',
  templateUrl: './session.html',
})
export class Session {
  private readonly router = inject(Router);
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);
  private readonly dialog = inject(RadDialog);
  protected readonly liveSession = inject(LiveSession);
  private readonly restTimer = inject(RestTimer);
  protected readonly wakeLock = inject(ScreenWakeLock);
  private readonly destroyRef = inject(DestroyRef);
  private readonly http = inject(HttpClient);

  protected readonly sessionLoad = signal<'loading' | 'failed' | 'loaded'>('loading');
  // What a swap, an added exercise or a discard couldn't do, until the next try.
  protected readonly changeError = signal<RequestErrorKind | 'changedElsewhere' | null>(null);
  private readonly now = signal(Date.now());
  // Every exercise the card or the picker may need, archived ones included (the session may hold one), by ID: loaded
  // with the session.
  protected readonly exercises = signal<ReadonlyMap<string, ExerciseResponse> | null>(null);
  protected readonly entries = this.liveSession.entries;
  protected readonly session = this.liveSession.session;
  protected readonly elapsed = computed(() => {
    const session = this.session();
    return session ? formatClock(this.now() - Date.parse(session.startedAt)) : null;
  });
  protected readonly canAddExercise = computed(() => {
    const session = this.session();
    return session !== null && canAddExercise(session);
  });
  protected readonly next = computed(() => {
    const session = this.session();
    return session ? nextSet(session) : null;
  });
  // The position of the exercise holding the next set to log; the last exercise once every set is logged.
  private readonly nextIndex = computed(() => {
    const exercises = this.session()?.exercises ?? [];
    const index = exercises.findIndex((exercise) => exercise.id === this.next()?.exerciseId);
    return index >= 0 ? index : exercises.length - 1;
  });
  // The opened exercise's position; null until the session loads (it then opens the exercise of the next set).
  private readonly openedIndex = signal<number | null>(null);
  // Within the session even after the exercise there was removed: the one after it, or the new last one.
  protected readonly shownIndex = computed(() => {
    const count = this.session()?.exercises.length ?? 0;
    return count === 0 ? null : Math.min(this.openedIndex() ?? this.nextIndex(), count - 1);
  });
  protected readonly shown = computed(() => {
    const index = this.shownIndex();
    return index === null ? null : (this.session()?.exercises[index] ?? null);
  });
  // The exercise list in portrait: `2. Bench press · 1/3`, or a dash for a skipped one.
  protected readonly exerciseOptions = computed(() =>
    (this.session()?.exercises ?? []).map((exercise, index) => ({
      value: index,
      label: `${index + 1}. ${exercise.exerciseName} · ${this.progressOf(exercise)}`,
    })),
  );
  // What the rest's end dialog says comes next: `Set 2 · Bench press · 40 kg × 10`.
  private readonly nextSetSummary = computed(() => {
    const next = this.next();
    const exercise = this.session()?.exercises.find((candidate) => candidate.id === next?.exerciseId);
    const details = exercise && this.exercises()?.get(exercise.exerciseId);
    const index = exercise?.sets.findIndex((set) => set.id === next?.setId) ?? -1;
    if (!exercise || !details || index < 0) {
      return null;
    }
    const values = formatSet(exercise.sets[index], valueFormatOf(details, this.languages.language(), this.transloco));
    return this.transloco.translate('session.rest.nextSet', {
      number: index + 1,
      exercise: exercise.exerciseName,
      values,
    });
  });
  protected readonly failed = computed(() => this.sessionLoad() === 'failed');
  protected readonly loaded = computed(() => this.sessionLoad() === 'loaded' && this.exercises() !== null);
  // A rest has ended and the page can name the next set. A boolean of its own, so a change to the session doesn't open
  // the dialog again.
  private readonly restEnded = computed(() => this.restTimer.cueShown() && this.loaded() && this.session() !== null);

  // The sidebar's box around the exercise list, once the session has loaded.
  private readonly exerciseList = viewChild<ElementRef<HTMLElement>>('exerciseList');

  constructor() {
    // The exercise list follows the opened exercise, however it was opened. Not after any other change, so a list
    // scrolled by hand stays where it was left.
    afterRenderEffect(() => {
      const list = this.exerciseList()?.nativeElement;
      if (list && this.shownIndex() !== null) {
        scrollToOpened(list);
      }
    });
    // The rest's end dialog follows the timer's cue: closing it dismisses the cue, and a cue gone otherwise (the
    // session replaced, the page left) closes it.
    effect((onCleanup) => {
      if (!this.restEnded()) {
        return;
      }
      const dialogRef = untracked(() =>
        this.dialog.open<void, RestEndDialogData>(RestEndDialog, {
          data: { nextSet: this.nextSetSummary },
          role: 'alertdialog',
          size: 'sm',
          ariaDescribedby: restEndDescriptionId,
        }),
      );
      const closed = dialogRef.closed.subscribe(() => this.dismissCue());
      onCleanup(() => {
        closed.unsubscribe();
        dialogRef.close();
      });
    });
    // The session ended while the page showed it (a save found it finished or discarded on another device):
    // back to the start page.
    effect(() => {
      if (this.sessionLoad() === 'loaded' && this.session() === null) {
        void this.router.navigate(['/']);
      }
    });
    void this.loadSession();
    const clock = setInterval(() => this.now.set(Date.now()), 1000);
    this.destroyRef.onDestroy(() => clearInterval(clock));
  }

  protected retry() {
    void this.loadSession();
  }

  protected loggedCount(exercise: SessionExerciseResponse) {
    return loggedSetCount([exercise]);
  }

  // `1/3` logged, or a dash for a skipped exercise.
  protected progressOf(exercise: SessionExerciseResponse) {
    return isSkipped(exercise) ? '—' : `${loggedSetCount([exercise])}/${exercise.sets.length}`;
  }

  protected open(index: number | null) {
    const count = this.session()?.exercises.length ?? 0;
    if (index !== null && index >= 0 && index < count) {
      this.openedIndex.set(index);
    }
  }

  protected openBy(step: -1 | 1) {
    const index = this.shownIndex();
    if (index !== null) {
      this.open(index + step);
    }
  }

  // Closing the rest's end dialog goes on to the set it named.
  private dismissCue() {
    this.restTimer.dismissCue();
    if (this.next()) {
      this.open(this.nextIndex());
    }
  }

  protected skipped(exercise: SessionExerciseResponse) {
    return isSkipped(exercise);
  }

  // What the exercise started from: its routine entry's start data, or a swap's or an extra's prefill. Undefined for a
  // routine exercise whose entry is gone from the routine since.
  protected prefillOf(exercise: SessionExerciseResponse) {
    if (exercise.kind === 'ROUTINE') {
      return exercise.routineEntryId ? this.entries().get(exercise.routineEntryId) : undefined;
    }
    return this.liveSession.prefills().get(exercise.exerciseId);
  }

  // The numbers of the session the target came from: the routine entry's, or a swap's or an extra's own last time.
  protected previousOf(exercise: SessionExerciseResponse): PreviousNumbersResponse | null {
    return this.prefillOf(exercise)?.previous ?? null;
  }

  // The note and mark of an exercise, asked for or offered after its last set to log. Closing it goes on to the
  // exercise of the next set (the rest keeps running); with none left, the one offered after a log goes on to the
  // session's summary, and the one asked for leaves the screen as it is.
  protected async openNoteAndMark(exercise: SessionExerciseResponse, afterLog: boolean) {
    await firstValueFrom(
      this.dialog.open<void, NoteAndMarkDialogData>(NoteAndMarkDialog, {
        data: { exerciseId: exercise.id },
        size: 'sm',
        ariaDescribedby: noteAndMarkDescriptionId,
      }).closed,
    );
    if (this.next()) {
      this.open(this.nextIndex());
    } else if (afterLog && this.session()) {
      await this.finish('completed');
    }
  }

  // Swapping pre-selects the replaced exercise's muscle groups, and leaves it out of the list.
  protected async swap(exercise: SessionExerciseResponse) {
    const replaced = this.exercises()?.get(exercise.exerciseId);
    const picked = await this.pick(
      'session.swapTitle',
      'session.swapSubtitle',
      exercise.exerciseId,
      replaced?.muscleGroups,
    );
    if (picked) {
      await this.tryChange(() => this.liveSession.swap(exercise.id, picked));
    }
  }

  protected async addExercise() {
    const picked = await this.pick('session.addExerciseTitle', 'session.addExerciseSubtitle');
    if (picked) {
      await this.tryChange(async () => {
        await this.liveSession.addExtra(picked);
        this.open((this.session()?.exercises.length ?? 0) - 1);
      });
    }
  }

  protected async discard() {
    const confirmed = await firstValueFrom(
      this.dialog.open<boolean>(DiscardSessionDialog, {
        role: 'alertdialog',
        size: 'sm',
        ariaDescribedby: discardSessionDescriptionId,
      }).closed,
    );
    if (!confirmed) {
      return;
    }
    await this.tryChange(async () => {
      if (await this.liveSession.discard()) {
        await this.router.navigate(['/']);
      } else {
        this.changeError.set('changedElsewhere');
      }
    });
  }

  // Finishing, asked for, offered for a forgotten session, or offered with the summary once every set is logged (which
  // also offers one more exercise); once finished, back to the start page.
  protected async finish(reason: FinishSessionDialogData['reason']) {
    const exercises = this.exercises();
    if (!exercises) {
      return;
    }
    const dialogRef = this.dialog.open<FinishSessionDialogResult, FinishSessionDialogData>(FinishSessionDialog, {
      data: { exercises, reason },
      ariaDescribedby: finishSessionDescriptionId,
    });
    // Leaving the page (the browser's Back closes the note and mark, which then opens the summary) takes the dialog
    // along, unless the session is finished: the dialog may still be saving the routine.
    const stopClosing = this.destroyRef.onDestroy(() => {
      if (this.session()) {
        dialogRef.close();
      }
    });
    const result = await firstValueFrom(dialogRef.closed);
    stopClosing();
    if (result === 'finished') {
      await this.router.navigate(['/']);
    } else if (result === 'addExercise') {
      await this.addExercise();
    }
  }

  private async pick(titleKey: string, subtitleKey: string, leftOut?: string, muscleGroups?: readonly MuscleGroup[]) {
    const exercises = [...(this.exercises()?.values() ?? [])]
      .filter((exercise) => !exercise.isArchived && exercise.id !== leftOut)
      .sort((first, second) => first.name.localeCompare(second.name));
    return firstValueFrom(
      this.dialog.open<ExerciseResponse, ExercisePickerDialogData>(ExercisePickerDialog, {
        data: { titleKey, subtitleKey, exercises, muscleGroups },
      }).closed,
    );
  }

  private async tryChange(change: () => Promise<void>) {
    this.changeError.set(null);
    try {
      await change();
    } catch (error) {
      this.changeError.set(requestErrorKind(error));
    }
  }

  // The set to do next, when it belongs to this exercise.
  protected nextSetIdOf(exercise: SessionExerciseResponse) {
    const next = this.next();
    return next?.exerciseId === exercise.id ? next.setId : null;
  }

  private async loadSession() {
    this.sessionLoad.set('loading');
    try {
      const [session] = await Promise.all([this.liveSession.load(), this.exercises() ?? this.loadExercises()]);
      if (!session) {
        await this.router.navigate(['/']);
        return;
      }
      this.sessionLoad.set('loaded');
      this.openedIndex.set(this.nextIndex());
      const forgottenSince = this.liveSession.forgottenSince();
      if (forgottenSince) {
        await this.finish({ forgottenSince });
      }
    } catch {
      this.sessionLoad.set('failed');
    }
  }

  private async loadExercises() {
    const lists = await Promise.all(
      [false, true].map(async (archived) =>
        ListExercisesResponse.parse(await firstValueFrom(this.http.get('/api/exercises', { params: { archived } }))),
      ),
    );
    this.exercises.set(new Map(lists.flat().map((exercise) => [exercise.id, exercise])));
  }
}

// Scrolls the list just far enough to show the opened exercise's row whole. By hand, as `scrollIntoView` may scroll the
// boxes around it too, and the card would jump.
function scrollToOpened(list: HTMLElement) {
  const row = list.querySelector('[aria-current="true"]')?.getBoundingClientRect();
  if (!row) {
    return;
  }
  const top = list.getBoundingClientRect().top + list.clientTop;
  const bottom = top + list.clientHeight;
  if (row.top < top) {
    list.scrollTop -= Math.ceil(top - row.top);
  } else if (row.bottom > bottom) {
    list.scrollTop += Math.ceil(row.bottom - bottom);
  }
}
