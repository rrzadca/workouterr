import { HttpStatusCode } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { form, FormField, FormRoot, validateStandardSchema, type TreeValidationResult } from '@angular/forms/signals';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';
import { RadFormField } from '@rrzadca/radinf-ui/form-field';
import { RadFormInputText } from '@rrzadca/radinf-ui/form-inputs/form-input-text';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { RadToast } from '@rrzadca/radinf-ui/toast';
import { DeleteAccountBody, type DeleteAccountRequest } from '@workouterr/api-client';
import { isFieldRejected, isStatus, requestErrorKind } from '../../../core/api/request-error';
import { AuthService } from '../../../core/auth/auth';

// The `aria-describedby` target the card passes when it opens this dialog.
export const deleteAccountDescriptionId = 'delete-account-description';

// Asked before the account is deleted (docs/design/screens/SettingsScreen.jsx, the delete dialog), confirmed with the
// password. Deleting logs every device out: the login page opens, with a toast saying the account is gone.
@Component({
  imports: [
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
  selector: 'app-delete-account-dialog',
  templateUrl: './delete-account-dialog.html',
})
export class DeleteAccountDialog {
  private readonly auth = inject(AuthService);
  private readonly dialogRef = inject<RadDialogRef<void>>(RadDialogRef);
  private readonly toast = inject(RadToast);
  private readonly transloco = inject(TranslocoService);

  protected readonly descriptionId = deleteAccountDescriptionId;

  protected readonly confirmation = signal<DeleteAccountRequest>({ password: '' });
  protected readonly confirmationForm = form(
    this.confirmation,
    (confirmation) => validateStandardSchema(confirmation, DeleteAccountBody),
    { submission: { action: () => this.deleteAccount() } },
  );

  // Keys under `settings.deleteAccount`, the template's prefix. The password's message once it is touched and invalid;
  // a wrong one is the API's answer.
  protected readonly passwordErrorKey = computed(() => {
    const password = this.confirmationForm.password();
    if (!password.touched() || !password.invalid()) {
      return null;
    }
    return password.getError('incorrectPassword') ? 'incorrectPassword' : 'passwordRequired';
  });
  protected readonly deleteErrorKey = computed(() => {
    const error = this.confirmationForm().errors()[0];
    return error ? error.kind : null;
  });

  protected cancel() {
    this.dialogRef.close();
  }

  // Runs only when the form is valid. A returned error goes on the form, or on the password.
  private async deleteAccount(): Promise<TreeValidationResult> {
    try {
      await this.auth.deleteAccount(this.confirmation());
    } catch (error) {
      if (isFieldRejected(error, 'password')) {
        return { kind: 'incorrectPassword', fieldTree: this.confirmationForm.password };
      }
      const kind = isStatus(error, HttpStatusCode.TooManyRequests) ? 'tooManyAttempts' : requestErrorKind(error);
      return kind ? { kind } : undefined;
    }
    this.dialogRef.close();
    this.toast.show(this.transloco.translate('settings.deleteAccount.deleted'), { variant: 'neutral' });
    return undefined;
  }
}
