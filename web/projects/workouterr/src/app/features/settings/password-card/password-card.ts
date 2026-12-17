import { HttpStatusCode } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { form, FormField, FormRoot, validateStandardSchema, type TreeValidationResult } from '@angular/forms/signals';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadCard, RadCardHeader } from '@rrzadca/radinf-ui/card';
import { RadFormField } from '@rrzadca/radinf-ui/form-field';
import { RadFormInputText } from '@rrzadca/radinf-ui/form-inputs/form-input-text';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import {
  ChangePasswordBody,
  type ChangePasswordRequest,
  changePasswordRequestNewPasswordMin,
} from '@workouterr/api-client';
import { isFieldRejected, isStatus, requestErrorKind } from '../../../core/api/request-error';
import { AccountSettingsService } from '../account-settings';

const emptyChange: ChangePasswordRequest = { currentPassword: '', newPassword: '' };

// Settings' password card: the current password and a new one. This device stays logged in, every other is logged out.
@Component({
  imports: [
    FormField,
    FormRoot,
    RadButton,
    RadCard,
    RadCardHeader,
    RadFormField,
    RadFormInputText,
    RadIcon,
    TranslocoDirective,
  ],
  selector: 'app-password-card',
  templateUrl: './password-card.html',
})
export class PasswordCard {
  private readonly accountSettings = inject(AccountSettingsService);

  // For the new password's hint and message: the contract's limit, so the text never repeats a number.
  protected readonly passwordMin = changePasswordRequestNewPasswordMin;

  protected readonly change = signal<ChangePasswordRequest>(emptyChange);
  protected readonly changeForm = form(this.change, (change) => validateStandardSchema(change, ChangePasswordBody), {
    submission: { action: () => this.changePassword() },
  });
  // Shown after a change, until the next one starts.
  protected readonly changed = signal(false);

  // Each field's message once it is touched and invalid; a wrong current password is the API's answer.
  protected readonly currentPasswordErrorKey = computed(() => {
    const currentPassword = this.changeForm.currentPassword();
    if (!currentPassword.touched() || !currentPassword.invalid()) {
      return null;
    }
    return currentPassword.getError('incorrectPassword')
      ? 'settings.password.incorrectPassword'
      : 'settings.password.currentPasswordRequired';
  });
  protected readonly newPasswordErrorKey = computed(() => {
    const newPassword = this.changeForm.newPassword();
    if (!newPassword.touched() || !newPassword.invalid()) {
      return null;
    }
    return newPassword.value() ? 'settings.password.newPasswordTooShort' : 'settings.password.newPasswordRequired';
  });
  protected readonly changeErrorKey = computed(() => {
    const error = this.changeForm().errors()[0];
    return error ? `settings.password.${error.kind}` : null;
  });

  // Runs only when the form is valid. A returned error goes on the form, or on the current password.
  private async changePassword(): Promise<TreeValidationResult> {
    this.changed.set(false);
    try {
      await this.accountSettings.changePassword(this.change());
    } catch (error) {
      if (isFieldRejected(error, 'currentPassword')) {
        return { kind: 'incorrectPassword', fieldTree: this.changeForm.currentPassword };
      }
      const kind = isStatus(error, HttpStatusCode.TooManyRequests) ? 'tooManyAttempts' : requestErrorKind(error);
      return kind ? { kind } : undefined;
    }
    // Empty again, without the "required" messages an empty, touched field would show.
    this.changeForm().reset(emptyChange);
    this.changed.set(true);
    return undefined;
  }
}
