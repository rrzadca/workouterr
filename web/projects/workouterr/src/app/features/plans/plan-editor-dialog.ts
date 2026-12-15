import { HttpStatusCode } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { form, FormField, FormRoot, validateStandardSchema } from '@angular/forms/signals';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadBadge } from '@rrzadca/radinf-ui/badge';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RAD_DIALOG_DATA, RadDialog, RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';
import { RadFormField } from '@rrzadca/radinf-ui/form-field';
import { RadFormInputSelect } from '@rrzadca/radinf-ui/form-inputs/form-input-select';
import { RadFormInputText } from '@rrzadca/radinf-ui/form-inputs/form-input-text';
import { RadFormInputTextarea } from '@rrzadca/radinf-ui/form-inputs/form-input-textarea';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { RadToast } from '@rrzadca/radinf-ui/toast';
import {
  PlanRequest,
  planRequestDescriptionMax,
  planRequestEntriesMax,
  planRequestNameMax,
  type PlanResponse,
  PlanWithArchivedRoutinesProblem,
  type RoutineResponse,
} from '@workouterr/api-client';
import { isStatus, requestErrorKind } from '../../core/api/request-error';
import { LanguageService } from '../../core/i18n/language';
import { closeAskingAboutChanges } from '../../layout/discard-changes-dialog/discard-changes-dialog';
import { pluralKey } from '../../shared/utils/plural';
import { sentAs, trim } from '../../shared/utils/sent-as';
import { PlanApi } from './plan-api';
import {
  planWithArchivedRoutinesDescriptionId,
  PlanWithArchivedRoutinesDialog,
  type PlanWithArchivedRoutinesDialogData,
} from './plan-with-archived-routines-dialog';

// What the form edits: the name and description as typed.
interface PlanDraft {
  name: string;
  description: string;
}

// One place in the rotation as the editor holds it. `id` is the stored entry's (null for one added here), so a save
// keeps it and the sessions done for it still move the rotation; `key` tracks it in the list either way.
interface EntryDraft {
  readonly key: string;
  readonly id: string | null;
  readonly routineId: string;
}

const requestFields = PlanRequest.shape;
const NameText = sentAs(trim, requestFields.name);
const DescriptionText = sentAs(trim, requestFields.description);

export interface PlanEditorDialogData {
  // The plan to edit, or null for a new one.
  readonly plan: PlanResponse | null;
  // Every routine of the account, archived ones included, by ID: an archived plan may hold archived routines.
  readonly routines: ReadonlyMap<string, RoutineResponse>;
}

// The plan form, in a dialog over the plans page (project scope, Training plans): name, description and the routines in
// rotation order (a routine may be there more than once). Archive or restore for a saved plan. The dialog closes with
// the plan as the API answered a save, archive or restore; Cancel, Escape or the backdrop close it with nothing.
@Component({
  imports: [
    FormField,
    FormRoot,
    RadBadge,
    RadButton,
    RadDialogFooter,
    RadDialogTitle,
    RadFormField,
    RadFormInputSelect,
    RadFormInputText,
    RadFormInputTextarea,
    RadIcon,
    TranslocoDirective,
  ],
  selector: 'app-plan-editor-dialog',
  templateUrl: './plan-editor-dialog.html',
})
export class PlanEditorDialog {
  private readonly dialog = inject(RadDialog);
  private readonly dialogRef = inject<RadDialogRef<PlanResponse>>(RadDialogRef);
  private readonly planApi = inject(PlanApi);
  private readonly toast = inject(RadToast);
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);

  private readonly data = inject<PlanEditorDialogData>(RAD_DIALOG_DATA);
  protected readonly plan = this.data.plan;
  private newEntryCount = 0;
  protected readonly limits = {
    nameMax: planRequestNameMax,
    descriptionMax: planRequestDescriptionMax,
    entriesMax: planRequestEntriesMax,
  };
  // What "Add to plan" offers: the active routines, by name.
  protected readonly routineOptions = [...this.data.routines.values()]
    .filter((routine) => !routine.isArchived)
    .sort((first, second) => first.name.localeCompare(second.name))
    .map((routine) => ({ value: routine.id, label: routine.name }));

  protected readonly draft = signal<PlanDraft>({
    name: this.plan?.name ?? '',
    description: this.plan?.description ?? '',
  });
  protected readonly planForm = form(
    this.draft,
    (draft) => {
      validateStandardSchema(draft.name, NameText);
      validateStandardSchema(draft.description, DescriptionText);
    },
    { submission: { action: () => this.save() } },
  );
  protected readonly entries = signal<EntryDraft[]>(
    (this.plan?.entries ?? []).map((entry) => ({ key: entry.id, id: entry.id, routineId: entry.routineId })),
  );
  protected readonly full = computed(() => this.entries().length >= planRequestEntriesMax);
  // The routine picked in the select, waiting for "Add to plan".
  protected readonly routineToAdd = signal<string | null>(null);

  protected readonly nameErrorKey = computed(() => {
    const name = this.planForm.name();
    if (!name.touched() || !name.invalid()) {
      return null;
    }
    return name.value().trim() === '' ? 'plans.nameRequired' : 'plans.nameTooLong';
  });
  protected readonly descriptionErrorKey = computed(() => {
    const description = this.planForm.description();
    return description.touched() && description.invalid() ? 'plans.descriptionTooLong' : null;
  });

  // The last request's own error (a key under `plans.`), cleared by the next one.
  protected readonly requestErrorKey = signal<string | null>(null);
  protected readonly archiving = signal(false);

  // What a save would send now, against what it would have sent on opening: any difference is an unsaved change, so
  // Cancel, Escape and the backdrop ask before throwing it away.
  private readonly openedWith = JSON.stringify(this.request());
  private readonly requestClose = closeAskingAboutChanges(() => JSON.stringify(this.request()) !== this.openedWith);

  protected routine(entry: EntryDraft) {
    return this.data.routines.get(entry.routineId) ?? null;
  }

  // "3 exercises", in the language's plural form.
  protected exerciseCount(routine: RoutineResponse) {
    const count = routine.entries.length;
    return this.transloco.translate(pluralKey('routines.exerciseCount', count, this.languages.language()), {
      count,
    });
  }

  // The select's value is untyped; only routine IDs are offered.
  protected pick(routineId: unknown) {
    this.routineToAdd.set(typeof routineId === 'string' ? routineId : null);
  }

  protected addRoutine() {
    const routineId = this.routineToAdd();
    if (!routineId || this.full()) {
      return;
    }
    this.newEntryCount++;
    this.entries.update((entries) => [...entries, { key: `new-${this.newEntryCount}`, id: null, routineId }]);
    this.routineToAdd.set(null);
  }

  protected move(index: number, by: number) {
    this.entries.update((entries) => {
      const moved = [...entries];
      [moved[index], moved[index + by]] = [moved[index + by], moved[index]];
      return moved;
    });
  }

  protected remove(key: string) {
    this.entries.update((entries) => entries.filter((entry) => entry.key !== key));
  }

  protected cancel() {
    this.requestClose();
  }

  protected async archive() {
    const plan = this.plan;
    if (!plan) {
      return;
    }
    await this.runAction(async () => {
      this.dialogRef.close(await this.planApi.archive(plan.id));
      this.toast.show(this.transloco.translate('plans.archived'), { variant: 'neutral' });
    });
  }

  protected async restore() {
    const plan = this.plan;
    if (!plan) {
      return;
    }
    await this.runAction(async () => {
      try {
        this.dialogRef.close(await this.planApi.restore(plan.id));
        this.toast.show(this.transloco.translate('plans.restored'), { variant: 'success' });
      } catch (error) {
        const routines = archivedRoutinesBlockingRestore(error);
        if (!routines) {
          throw error;
        }
        this.dialog.open<void, PlanWithArchivedRoutinesDialogData>(PlanWithArchivedRoutinesDialog, {
          data: { planName: plan.name, routines },
          role: 'alertdialog',
          ariaDescribedby: planWithArchivedRoutinesDescriptionId,
        });
      }
    });
  }

  // Runs only when the name and description are valid; the routines are checked here.
  private async save() {
    this.requestErrorKey.set(null);
    if (this.entries().length === 0) {
      this.requestErrorKey.set('plans.entriesRequired');
      return undefined;
    }
    const plan = this.plan;
    const request = this.request();
    try {
      const saved = plan ? await this.planApi.update(plan.id, request) : await this.planApi.create(request);
      this.dialogRef.close(saved);
      this.toast.show(this.transloco.translate('plans.saved'), { variant: 'success' });
    } catch (error) {
      // Only a create answers 409, for the account's plan limit.
      const limitReached = !plan && isStatus(error, HttpStatusCode.Conflict);
      this.requestErrorKey.set(limitReached ? 'plans.limitReached' : errorKey(error));
    }
    return undefined;
  }

  // What is sent: trimmed texts (an empty description is none) and the entries in their order, each with its ID when it
  // is a stored one.
  private request(): PlanRequest {
    const { name, description } = this.draft();
    return {
      name: name.trim(),
      description: description.trim() === '' ? null : description.trim(),
      entries: this.entries().map((entry) => ({ id: entry.id, routineId: entry.routineId })),
    };
  }

  // Archive and restore: one at a time, with the failure shown under the buttons.
  private async runAction(action: () => Promise<void>) {
    this.requestErrorKey.set(null);
    this.archiving.set(true);
    try {
      await action();
    } catch (error) {
      this.requestErrorKey.set(errorKey(error));
    } finally {
      this.archiving.set(false);
    }
  }
}

// The routines from the restore's 409, or null for any other failure.
function archivedRoutinesBlockingRestore(error: unknown) {
  if (!isStatus(error, HttpStatusCode.Conflict)) {
    return null;
  }
  const problem = PlanWithArchivedRoutinesProblem.safeParse(error.error);
  return problem.success ? problem.data.routines : null;
}

// A request's failure as a key under `plans.`: the 404 every call on a plan can answer, then the ones every request
// has. A 409 means something different per call, so the caller checks it first.
function errorKey(error: unknown) {
  if (isStatus(error, HttpStatusCode.NotFound)) {
    return 'plans.notFound';
  }
  const kind = requestErrorKind(error);
  return kind ? `plans.${kind}` : null;
}
