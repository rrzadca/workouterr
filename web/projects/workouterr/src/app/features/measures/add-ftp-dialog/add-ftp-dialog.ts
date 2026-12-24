import { httpResource } from '@angular/common/http';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { form, FormField, FormRoot, validateStandardSchema } from '@angular/forms/signals';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';
import { RadFormField } from '@rrzadca/radinf-ui/form-field';
import { RadFormInputText } from '@rrzadca/radinf-ui/form-inputs/form-input-text';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import {
  AddFtpResultRequest,
  addFtpResultRequestWattsMax,
  addFtpResultRequestWattsMin,
  addFtpResultRequestWeightKgMax,
  addFtpResultRequestWeightKgMin,
  GetBodyWeightOfDateResponse,
} from '@workouterr/api-client';
import { requestErrorKind, type RequestErrorKind } from '../../../core/api/request-error';
import { LanguageService } from '../../../core/i18n/language';
import { formatDecimal, parseDecimal, parseWholeNumber } from '../../../core/utils/format';
import { sentAs } from '../../../core/utils/sent-as';
import { closeAskingAboutChanges } from '../../../layout/discard-changes-dialog/discard-changes-dialog';
import { BodyApi } from '../body-api';
import { EntryDateField } from '../entry-date-field/entry-date-field';
import { EntryDateText, todayText } from '../entry-date-field/entry-date';

const WattsText = sentAs(parseWholeNumber, AddFtpResultRequest.shape.watts);
// The request can do without a weight, for older clients; the form can't: an empty field is NaN, which no number is.
const WeightText = sentAs(parseDecimal, AddFtpResultRequest.shape.weightKg);

// Adds an FTP result and that day's weight, which the API stores as a weighing (project scope, Body measures). The weight
// of the form's date is filled in when the date has one. Closes with true once both are saved; Cancel, Escape and the
// backdrop close it with nothing.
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
  selector: 'app-add-ftp-dialog',
  templateUrl: './add-ftp-dialog.html',
})
export class AddFtpDialog {
  private readonly bodyApi = inject(BodyApi);
  private readonly dialogRef = inject<RadDialogRef<boolean>>(RadDialogRef);
  private readonly languages = inject(LanguageService);

  // For the messages: the contract's limits, so the texts never repeat a number.
  protected readonly wattsLimits = { min: addFtpResultRequestWattsMin, max: addFtpResultRequestWattsMax };
  protected readonly weightLimits = { min: addFtpResultRequestWeightKgMin, max: addFtpResultRequestWeightKgMax };

  private readonly openedOn = todayText();
  // The numbers as typed, so a mistyped "25o" stays as it is until it is corrected.
  private readonly draft = signal({ watts: '', weight: '', date: this.openedOn });
  protected readonly ftpForm = form(
    this.draft,
    (draft) => {
      validateStandardSchema(draft.watts, WattsText);
      validateStandardSchema(draft.weight, WeightText);
      validateStandardSchema(draft.date, EntryDateText);
    },
    { submission: { action: () => this.save() } },
  );
  protected readonly wattsInvalid = computed(() => {
    const watts = this.ftpForm.watts();
    return watts.touched() && watts.invalid();
  });
  protected readonly weightInvalid = computed(() => {
    const weight = this.ftpForm.weight();
    return weight.touched() && weight.invalid();
  });
  protected readonly errorKind = signal<RequestErrorKind | null>(null);

  // On its own, so typing in the other fields asks for nothing.
  private readonly date = computed(() => this.draft().date);
  // The weight of the form's date. Another date cancels the request before it; a missing or later one asks nothing.
  private readonly weightOfDate = httpResource(
    () =>
      EntryDateText.safeParse(this.date()).success
        ? { url: '/api/body/weights', params: { date: this.date() } }
        : undefined,
    { parse: GetBodyWeightOfDateResponse.parse },
  );
  // The user's own weight, typed or changed; a filled-in one isn't, nor is an emptied field.
  private readonly hasOwnWeight = computed(() => {
    const weight = this.ftpForm.weight();
    return weight.dirty() && weight.value() !== '';
  });

  protected readonly cancel = closeAskingAboutChanges(() => {
    const { watts, date } = this.draft();
    return watts !== '' || date !== this.openedOn || this.hasOwnWeight();
  });

  constructor() {
    // Fills in the date's weight. Without an answer (not yet, or a failure) or a weight the field is emptied, so a quick
    // Save never stores another day's weight.
    effect(() => {
      const weightKg = this.weightOfDate.hasValue() ? this.weightOfDate.value().weightKg : null;
      untracked(() => {
        const text = weightKg === null ? '' : formatDecimal(weightKg, this.languages.language());
        const weight = this.ftpForm.weight();
        // `reset` sets the value and leaves the field untouched and not dirty, so a filled-in weight never counts as
        // the user's. Not for the same text: it would take away the message of an empty field.
        if (!this.hasOwnWeight() && weight.value() !== text) {
          weight.reset(text);
        }
      });
    });
  }

  // Runs only when the form is valid.
  private async save() {
    const { watts, weight, date } = this.draft();
    this.errorKind.set(null);
    try {
      await this.bodyApi.addFtp({ date, watts: parseWholeNumber(watts), weightKg: parseDecimal(weight) });
      this.dialogRef.close(true);
    } catch (error) {
      this.errorKind.set(requestErrorKind(error));
    }
    return undefined;
  }
}
