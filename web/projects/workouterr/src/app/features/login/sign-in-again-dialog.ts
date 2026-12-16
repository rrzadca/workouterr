import { Component, computed, inject, signal } from '@angular/core';
import { form, FormField, FormRoot, validateStandardSchema } from '@angular/forms/signals';
import { Router } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';
import { RadFormField } from '@rrzadca/radinf-ui/form-field';
import { RadFormInputText } from '@rrzadca/radinf-ui/form-inputs/form-input-text';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { LoginBody, type LoginRequest } from '@workouterr/api-client';
import { AuthService } from '../../core/auth/auth';
import { loginErrorKind } from './login';

// The `aria-describedby` target the app passes when it opens this dialog.
export const signInAgainDescriptionId = 'sign-in-again-description';

// The login form over the page when the login ended while this device held session data the API hasn't stored
// (project scope, Accounts → expired login): the data stays, and sync sends it once the same user is logged in again.
// Another user may log in instead: the previous user's data is then deleted (`AuthService`), as the form says, and the
// start page opens. It closes only by logging in.
@Component({
  imports: [
    FormField,
    FormRoot,
    RadButton,
    RadDialogTitle,
    RadFormField,
    RadFormInputText,
    RadIcon,
    TranslocoDirective,
  ],
  selector: 'app-sign-in-again-dialog',
  templateUrl: './sign-in-again-dialog.html',
})
export class SignInAgainDialog {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly dialogRef = inject<RadDialogRef<void>>(RadDialogRef);

  // Whose data waits: the email starts as theirs.
  private readonly previousUser = this.auth.currentUser();
  protected readonly descriptionId = signInAgainDescriptionId;

  protected readonly credentials = signal<LoginRequest>({ email: this.previousUser?.email ?? '', password: '' });
  protected readonly loginForm = form(
    this.credentials,
    (credentials) => validateStandardSchema(credentials, LoginBody),
    { submission: { action: () => this.login() } },
  );

  protected readonly emailErrorKey = computed(() => {
    const email = this.loginForm.email();
    if (!email.touched() || !email.invalid()) {
      return null;
    }
    return email.value() ? 'login.emailTooLong' : 'login.emailRequired';
  });
  protected readonly passwordErrorKey = computed(() => {
    const password = this.loginForm.password();
    return password.touched() && password.invalid() ? 'login.passwordRequired' : null;
  });
  protected readonly loginErrorKey = computed(() => {
    const error = this.loginForm().errors()[0];
    return error ? `login.${error.kind}` : null;
  });
  // Another address than the one whose data waits: the form warns that it will be deleted.
  protected readonly anotherUser = computed(
    () =>
      !!this.previousUser &&
      this.loginForm.email().value().trim().toLowerCase() !== this.previousUser.email.toLowerCase(),
  );

  private async login() {
    try {
      await this.auth.login(this.credentials());
    } catch (error) {
      const kind = loginErrorKind(error);
      return kind ? { kind } : undefined;
    }
    this.dialogRef.close();
    if (this.auth.currentUser()?.id !== this.previousUser?.id) {
      await this.router.navigateByUrl('/');
    }
    return undefined;
  }
}
