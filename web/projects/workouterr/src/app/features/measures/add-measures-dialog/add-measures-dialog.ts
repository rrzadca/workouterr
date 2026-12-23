import { Component, computed, inject, signal } from '@angular/core';
import { form, FormField, FormRoot, validate, validateStandardSchema } from '@angular/forms/signals';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';
import { RadFormField } from '@rrzadca/radinf-ui/form-field';
import { RadFormInputText } from '@rrzadca/radinf-ui/form-inputs/form-input-text';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import {
  AddBodyMeasuresRequest,
  addBodyMeasuresRequestChestCmMax,
  addBodyMeasuresRequestChestCmMin,
} from '@workouterr/api-client';
import { requestErrorKind, type RequestErrorKind } from '../../../core/api/request-error';
import { parseDecimal } from '../../../core/utils/format';
import { sentAs } from '../../../core/utils/sent-as';
import { closeAskingAboutChanges } from '../../../layout/discard-changes-dialog/discard-changes-dialog';
import { BodyApi } from '../body-api';
import { EntryDateField } from '../entry-date-field/entry-date-field';
import { EntryDateText, todayText } from '../entry-date-field/entry-date';
import { type MeasureName, measureNames } from '../measures-format';

// A typed measure as it is sent: nothing for an empty field, which leaves it out of the request.
const parseMeasure = (text: string) => (text.trim() === '' ? undefined : parseDecimal(text));

const requestFields = AddBodyMeasuresRequest.shape;

// Adds an entry of body measures, any of the four (project scope, Body measures). Closes like `AddWeightDialog`.
@Component({
  imports: [
    EntryDateField,
    FormField,
    FormRoot,
    RadButton,
    RadDialogFooter,
    RadDialogTitle,
    RadFormField,
    RadFormInputText,
    RadIcon,
    TranslocoDirective,
  ],
  selector: 'app-add-measures-dialog',
  templateUrl: './add-measures-dialog.html',
})
export class AddMeasuresDialog {
  private readonly bodyApi = inject(BodyApi);
  private readonly dialogRef = inject<RadDialogRef<boolean>>(RadDialogRef);

  protected readonly measureNames = measureNames;
  // For the message: the contract's limits, the same for every measure.
  protected readonly limits = { min: addBodyMeasuresRequestChestCmMin, max: addBodyMeasuresRequestChestCmMax };

  // The measures as typed.
  private readonly draft = signal({ chest: '', arm: '', waist: '', leg: '', date: todayText() });
  protected readonly measuresForm = form(
    this.draft,
    (draft) => {
      for (const name of measureNames) {
        validateStandardSchema(draft[name], sentAs(parseMeasure, requestFields[`${name}Cm`]));
      }
      validateStandardSchema(draft.date, EntryDateText);
      validate(draft, ({ value }) =>
        measureNames.every((name) => value()[name].trim() === '') ? { kind: 'noMeasure' } : undefined,
      );
    },
    { submission: { action: () => this.save(), onInvalid: () => this.saveRefused.set(true) } },
  );
  // Whether Save found the form invalid: "at least one" is said only then, not on leaving the first empty field.
  private readonly saveRefused = signal(false);
  protected readonly noMeasure = computed(
    () =>
      this.saveRefused() &&
      this.measuresForm()
        .errors()
        .some((error) => error.kind === 'noMeasure'),
  );
  protected readonly errorKind = signal<RequestErrorKind | null>(null);

  private readonly openedWith = JSON.stringify(this.draft());
  protected readonly cancel = closeAskingAboutChanges(() => JSON.stringify(this.draft()) !== this.openedWith);

  protected isInvalid(name: MeasureName) {
    const field = this.measuresForm[name]();
    return field.touched() && field.invalid();
  }

  // Runs only when the form is valid.
  private async save() {
    const draft = this.draft();
    this.errorKind.set(null);
    try {
      // JSON leaves out the undefined ones.
      await this.bodyApi.addMeasures({
        date: draft.date,
        chestCm: parseMeasure(draft.chest),
        armCm: parseMeasure(draft.arm),
        waistCm: parseMeasure(draft.waist),
        legCm: parseMeasure(draft.leg),
      });
      this.dialogRef.close(true);
    } catch (error) {
      this.errorKind.set(requestErrorKind(error));
    }
    return undefined;
  }
}
