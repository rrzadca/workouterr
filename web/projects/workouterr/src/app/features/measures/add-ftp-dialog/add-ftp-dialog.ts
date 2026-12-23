import { Component, computed, inject, signal } from '@angular/core';
import { form, FormField, FormRoot, validateStandardSchema } from '@angular/forms/signals';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';
import { RadFormField } from '@rrzadca/radinf-ui/form-field';
import { RadFormInputText } from '@rrzadca/radinf-ui/form-inputs/form-input-text';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { AddFtpResultRequest, addFtpResultRequestWattsMax, addFtpResultRequestWattsMin } from '@workouterr/api-client';
import { requestErrorKind, type RequestErrorKind } from '../../../core/api/request-error';
import { parseWholeNumber } from '../../../core/utils/format';
import { sentAs } from '../../../core/utils/sent-as';
import { closeAskingAboutChanges } from '../../../layout/discard-changes-dialog/discard-changes-dialog';
import { BodyApi } from '../body-api';
import { EntryDateField } from '../entry-date-field/entry-date-field';
import { EntryDateText, todayText } from '../entry-date-field/entry-date';

const WattsText = sentAs(parseWholeNumber, AddFtpResultRequest.shape.watts);

// Adds an FTP result (project scope, Body measures). Closes with true once it is saved; Cancel, Escape and the backdrop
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
  selector: 'app-add-ftp-dialog',
  templateUrl: './add-ftp-dialog.html',
})
export class AddFtpDialog {
  private readonly bodyApi = inject(BodyApi);
  private readonly dialogRef = inject<RadDialogRef<boolean>>(RadDialogRef);

  // For the message: the contract's limits, so the text never repeats a number.
  protected readonly limits = { min: addFtpResultRequestWattsMin, max: addFtpResultRequestWattsMax };

  // The watts as typed, so a mistyped "25o" stays as it is until it is corrected.
  private readonly draft = signal({ watts: '', date: todayText() });
  protected readonly ftpForm = form(
    this.draft,
    (draft) => {
      validateStandardSchema(draft.watts, WattsText);
      validateStandardSchema(draft.date, EntryDateText);
    },
    { submission: { action: () => this.save() } },
  );
  protected readonly wattsInvalid = computed(() => {
    const watts = this.ftpForm.watts();
    return watts.touched() && watts.invalid();
  });
  protected readonly errorKind = signal<RequestErrorKind | null>(null);

  private readonly openedWith = JSON.stringify(this.draft());
  protected readonly cancel = closeAskingAboutChanges(() => JSON.stringify(this.draft()) !== this.openedWith);

  // Runs only when the form is valid.
  private async save() {
    const { watts, date } = this.draft();
    this.errorKind.set(null);
    try {
      await this.bodyApi.addFtp({ date, watts: parseWholeNumber(watts) });
      this.dialogRef.close(true);
    } catch (error) {
      this.errorKind.set(requestErrorKind(error));
    }
    return undefined;
  }
}
