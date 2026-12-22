import { Component, computed, inject, signal } from '@angular/core';
import { form, FormField, FormRoot, validateStandardSchema } from '@angular/forms/signals';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';
import { RadFormField } from '@rrzadca/radinf-ui/form-field';
import { RadFormInputText } from '@rrzadca/radinf-ui/form-inputs/form-input-text';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import {
  AddBodyWeightRequest,
  addBodyWeightRequestWeightKgMax,
  addBodyWeightRequestWeightKgMin,
} from '@workouterr/api-client';
import { requestErrorKind, type RequestErrorKind } from '../../../core/api/request-error';
import { parseDecimal } from '../../../core/utils/format';
import { sentAs } from '../../../core/utils/sent-as';
import { closeAskingAboutChanges } from '../../../layout/discard-changes-dialog/discard-changes-dialog';
import { BodyApi } from '../body-api';
import { EntryDateField } from '../entry-date-field/entry-date-field';
import { EntryDateText, todayText } from '../entry-date-field/entry-date';

const WeightText = sentAs(parseDecimal, AddBodyWeightRequest.shape.weightKg);

// Adds a body weight (project scope, Body measures). Closes with true once it is saved; Cancel, Escape and the backdrop
// close it with nothing.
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
  selector: 'app-add-weight-dialog',
  templateUrl: './add-weight-dialog.html',
})
export class AddWeightDialog {
  private readonly bodyApi = inject(BodyApi);
  private readonly dialogRef = inject<RadDialogRef<boolean>>(RadDialogRef);

  // For the message: the contract's limits, so the text never repeats a number.
  protected readonly limits = { min: addBodyWeightRequestWeightKgMin, max: addBodyWeightRequestWeightKgMax };

  // The weight as typed, so "82," stays as it is until it is sent.
  private readonly draft = signal({ weight: '', date: todayText() });
  protected readonly weightForm = form(
    this.draft,
    (draft) => {
      validateStandardSchema(draft.weight, WeightText);
      validateStandardSchema(draft.date, EntryDateText);
    },
    { submission: { action: () => this.save() } },
  );
  protected readonly weightInvalid = computed(() => {
    const weight = this.weightForm.weight();
    return weight.touched() && weight.invalid();
  });
  protected readonly errorKind = signal<RequestErrorKind | null>(null);

  private readonly openedWith = JSON.stringify(this.draft());
  protected readonly cancel = closeAskingAboutChanges(() => JSON.stringify(this.draft()) !== this.openedWith);

  // Runs only when the form is valid.
  private async save() {
    const { weight, date } = this.draft();
    this.errorKind.set(null);
    try {
      await this.bodyApi.addWeight({ date, weightKg: parseDecimal(weight) });
      this.dialogRef.close(true);
    } catch (error) {
      this.errorKind.set(requestErrorKind(error));
    }
    return undefined;
  }
}
