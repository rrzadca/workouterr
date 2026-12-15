import { HttpStatusCode } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import {
  form,
  FormField,
  FormRoot,
  validate,
  validateStandardSchema,
  type TreeValidationResult,
} from '@angular/forms/signals';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadBadge } from '@rrzadca/radinf-ui/badge';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadCard, RadCardHeader } from '@rrzadca/radinf-ui/card';
import { RadFormField } from '@rrzadca/radinf-ui/form-field';
import { RadFormInputText } from '@rrzadca/radinf-ui/form-inputs/form-input-text';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { ChangeEmailBody, type ChangeEmailRequest } from '@workouterr/api-client';
import { isFieldRejected, isStatus, requestErrorKind } from '../../core/api/request-error';
import { AuthService } from '../../core/auth/auth';
import { AccountSettingsService } from './account-settings';

const emptyChange: ChangeEmailRequest = { newEmail: '', password: '' };

// Settings' email card: the current address, the form that asks to change it (new address and the password), and the
// pending change, which waits for the link sent to the new address and can be sent again or cancelled. Confirming the
// link logs out every device, so this card never shows the change done.
@Component({
  imports: [
    FormField,
    FormRoot,
    RadBadge,
    RadButton,
    RadCard,
    RadCardHeader,
    RadFormField,
    RadFormInputText,
    RadIcon,
    TranslocoDirective,
  ],
  selector: 'app-email-card',
  templateUrl: './email-card.html',
})
export class EmailCard {
  private readonly auth = inject(AuthService);
  private readonly accountSettings = inject(AccountSettingsService);

  protected readonly email = computed(() => this.auth.currentUser()?.email ?? '');
  protected readonly pendingEmail = computed(() => {
    const settings = this.accountSettings.settings;
    return settings.hasValue() ? (settings.value().pendingEmail ?? null) : null;
  });

  protected readonly formOpen = signal(false);
  protected readonly change = signal<ChangeEmailRequest>(emptyChange);
  // The limits come from the contract (ChangeEmailBody); the current address is checked here too, so the API's refusal
  // of it is never the first the user hears.
  protected readonly changeForm = form(
    this.change,
    (change) => {
      validateStandardSchema(change, ChangeEmailBody);
      validate(change.newEmail, ({ value }) =>
        value().trim().toLowerCase() === this.email().toLowerCase() ? { kind: 'sameEmail' } : null,
      );
    },
    { submission: { action: () => this.sendLink() } },
  );

  // Each field's message once it is touched and invalid; the API's own refusals (set by `sendLink()`) first.
  protected readonly newEmailErrorKey = computed(() => {
    const newEmail = this.changeForm.newEmail();
    if (!newEmail.touched() || !newEmail.invalid()) {
      return null;
    }
    for (const kind of ['sameEmail', 'newEmailRefused'] as const) {
      if (newEmail.getError(kind)) {
        return `settings.email.${kind}`;
      }
    }
    return newEmail.value() ? 'settings.email.newEmailInvalid' : 'settings.email.newEmailRequired';
  });
  protected readonly passwordErrorKey = computed(() => {
    const password = this.changeForm.password();
    if (!password.touched() || !password.invalid()) {
      return null;
    }
    return password.getError('incorrectPassword')
      ? 'settings.email.incorrectPassword'
      : 'settings.email.passwordRequired';
  });
  // The form's own errors (too many attempts, no connection); editing a field clears them.
  protected readonly changeErrorKey = computed(() => {
    const error = this.changeForm().errors()[0];
    return error ? `settings.email.${error.kind}` : null;
  });

  // The pending change's buttons: which one is waiting for the API, and what the last one said.
  protected readonly pendingAction = signal<'resend' | 'cancel' | null>(null);
  protected readonly pendingNoticeKey = signal<string | null>(null);

  protected openForm() {
    this.changeForm().reset(emptyChange);
    this.formOpen.set(true);
  }

  protected closeForm() {
    this.formOpen.set(false);
  }

  protected async resend() {
    await this.runPendingAction('resend', () => this.accountSettings.resendEmailChange(), 'settings.email.resent');
  }

  protected async cancelChange() {
    await this.runPendingAction('cancel', () => this.accountSettings.cancelEmailChange(), null);
  }

  private async runPendingAction(action: 'resend' | 'cancel', call: () => Promise<void>, successKey: string | null) {
    this.pendingAction.set(action);
    this.pendingNoticeKey.set(null);
    try {
      await call();
      this.pendingNoticeKey.set(successKey);
    } catch (error) {
      const kind = isStatus(error, HttpStatusCode.TooManyRequests) ? 'tooManyResends' : requestErrorKind(error);
      this.pendingNoticeKey.set(kind ? `settings.email.${kind}` : null);
    } finally {
      this.pendingAction.set(null);
    }
  }

  // Runs only when the form is valid. A returned error goes on the form, or on the field the API refused.
  private async sendLink(): Promise<TreeValidationResult> {
    try {
      await this.accountSettings.changeEmail({ ...this.change(), newEmail: this.change().newEmail.trim() });
    } catch (error) {
      if (isFieldRejected(error, 'password')) {
        return { kind: 'incorrectPassword', fieldTree: this.changeForm.password };
      }
      if (isFieldRejected(error, 'newEmail')) {
        return { kind: 'newEmailRefused', fieldTree: this.changeForm.newEmail };
      }
      const kind = isStatus(error, HttpStatusCode.TooManyRequests) ? 'tooManyAttempts' : requestErrorKind(error);
      return kind ? { kind } : undefined;
    }
    this.pendingNoticeKey.set(null);
    this.formOpen.set(false);
    return undefined;
  }
}
