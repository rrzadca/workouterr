import { HttpClient, HttpStatusCode } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { form, FormField, FormRoot, validateStandardSchema } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadFormField } from '@rrzadca/radinf-ui/form-field';
import { RadFormInputText } from '@rrzadca/radinf-ui/form-inputs/form-input-text';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { RequestPasswordResetBody, type RequestPasswordResetRequest } from '@workouterr/api-client';
import { firstValueFrom } from 'rxjs';
import { isStatus, requestErrorKind } from '../../../core/api/request-error';
import { AuthLayout } from '../../../layout/auth-layout/auth-layout';

// The login page's "Forgot password?": asks for a reset link. The API answers the same whether or not the address has
// an account, so the page does too.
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
  selector: 'app-forgot-password',
  templateUrl: './forgot-password.html',
})
export class ForgotPassword {
  private readonly http = inject(HttpClient);

  protected readonly request = signal<RequestPasswordResetRequest>({ email: '' });
  protected readonly requestForm = form(
    this.request,
    (request) => validateStandardSchema(request, RequestPasswordResetBody),
    { submission: { action: () => this.send() } },
  );
  // The address the link went to, once sent: the page then says to check that inbox.
  protected readonly sentTo = signal<string | null>(null);

  protected readonly emailErrorKey = computed(() => {
    const email = this.requestForm.email();
    if (!email.touched() || !email.invalid()) {
      return null;
    }
    return email.value() ? 'passwordReset.emailInvalid' : 'passwordReset.emailRequired';
  });
  protected readonly sendErrorKey = computed(() => {
    const error = this.requestForm().errors()[0];
    return error ? `passwordReset.${error.kind}` : null;
  });

  private async send() {
    const email = this.request().email.trim();
    try {
      await firstValueFrom(this.http.post('/api/auth/forgot-password', { email }));
    } catch (error) {
      const kind = isStatus(error, HttpStatusCode.TooManyRequests) ? 'tooManyAttempts' : requestErrorKind(error);
      return kind ? { kind } : undefined;
    }
    this.sentTo.set(email);
    return undefined;
  }
}
