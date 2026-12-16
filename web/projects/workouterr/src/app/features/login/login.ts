import { HttpErrorResponse, HttpStatusCode } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { type FieldTree, form, FormField, FormRoot, validateStandardSchema } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { LoginBody, type LoginRequest } from '@workouterr/api-client';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadFormField } from '@rrzadca/radinf-ui/form-field';
import { RadFormInputText } from '@rrzadca/radinf-ui/form-inputs/form-input-text';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { AuthService } from '../../core/auth/auth';
import { AuthLayout } from '../../layout/auth-layout/auth-layout';

@Component({
  imports: [
    AuthLayout,
    FormField,
    FormRoot,
    RadButton,
    RadFormField,
    RadFormInputText,
    RadIcon,
    RouterLink,
    TranslocoDirective,
  ],
  selector: 'app-login',
  templateUrl: './login.html',
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly credentials = signal<LoginRequest>({ email: '', password: '' });
  // The limits come from the contract: LoginBody is the zod schema generated from the API's LoginRequest.
  protected readonly loginForm = form(
    this.credentials,
    (credentials) => validateStandardSchema(credentials, LoginBody),
    {
      submission: { action: () => this.login() },
    },
  );

  protected readonly errorKeys = loginFormErrorKeys(this.loginForm);

  // Runs only when the form is valid. A returned error goes on the form, where `errorKeys.login` shows it.
  private async login() {
    try {
      await this.auth.login(this.credentials());
    } catch (error) {
      return loginFormError(error);
    }
    await this.router.navigateByUrl('/');
    return undefined;
  }
}

// The login form's messages, as translation keys, shared by the login page and `SignInAgainDialog`: each field's once
// it is touched (left, or the form submitted) and invalid (`<rad-form-field>` shows any `error` it is given, so the
// page decides when), and the login's own error (`loginFormError`), cleared by editing a field. The schema's only
// email rules are "not empty" and the length limit.
export function loginFormErrorKeys(loginForm: FieldTree<LoginRequest>) {
  return {
    email: computed(() => {
      const email = loginForm.email();
      if (!email.touched() || !email.invalid()) {
        return null;
      }
      return email.value() ? 'login.emailTooLong' : 'login.emailRequired';
    }),
    password: computed(() => {
      const password = loginForm.password();
      return password.touched() && password.invalid() ? 'login.passwordRequired' : null;
    }),
    login: computed(() => {
      const error = loginForm().errors()[0];
      return error ? `login.${error.kind}` : null;
    }),
  };
}

// What a failed login's submission action returns: the error the form shows (`errorKeys.login`), if any.
export function loginFormError(error: unknown) {
  const kind = loginErrorKind(error);
  return kind ? { kind } : undefined;
}

// The form's own errors, each a key under `login.` in the translations.
type LoginErrorKind = 'invalidCredentials' | 'tooManyAttempts' | 'unreachable' | 'serverError';

// What a failed login shows on the form. A 426 shows nothing: the "new version" dialog already covers the page. A
// response that isn't an HttpErrorResponse failed the contract's schema, a bug like a 403 or 415 from the CSRF guard:
// the user can only try again later.
export function loginErrorKind(error: unknown): LoginErrorKind | null {
  if (!(error instanceof HttpErrorResponse)) {
    return 'serverError';
  }
  switch (error.status) {
    // No response at all: no connection, or nothing answering at the server's address.
    case 0:
      return 'unreachable';
    case HttpStatusCode.Unauthorized:
      return 'invalidCredentials';
    // Too many failed attempts for this email or from this network: the API answers 429 until some leave its window,
    // even to the right password.
    case HttpStatusCode.TooManyRequests:
      return 'tooManyAttempts';
    case HttpStatusCode.UpgradeRequired:
      return null;
    default:
      return 'serverError';
  }
}
