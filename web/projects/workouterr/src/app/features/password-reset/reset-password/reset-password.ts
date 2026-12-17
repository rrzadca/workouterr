import { HttpClient, HttpStatusCode } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { form, FormField, FormRoot, validateStandardSchema } from '@angular/forms/signals';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadFormField } from '@rrzadca/radinf-ui/form-field';
import { RadFormInputText } from '@rrzadca/radinf-ui/form-inputs/form-input-text';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import {
  ResetPasswordBody,
  type ResetPasswordRequest,
  resetPasswordRequestNewPasswordMin,
} from '@workouterr/api-client';
import { firstValueFrom } from 'rxjs';
import { isStatus, requestErrorKind } from '../../../core/api/request-error';
import { AuthService } from '../../../core/auth/auth';
import { AuthLayout } from '../../../layout/auth-layout/auth-layout';

// What the page shows: the new password's form, the link that can't be used (expired, used, altered: the API never
// says which), or the password changed.
type ResetPasswordView = 'form' | 'linkGone' | 'done';

// The reset email's link opens /reset-password?user=<id>&token=<token>. No guard: the link may be opened on a device
// that is logged in, and the reset logs that one out too.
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
  selector: 'app-reset-password',
  templateUrl: './reset-password.html',
})
export class ResetPassword {
  private readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  private readonly link = inject(ActivatedRoute).snapshot.queryParamMap;
  // For the password's hint and message: the contract's limit.
  protected readonly passwordMin = resetPasswordRequestNewPasswordMin;

  protected readonly view = signal<ResetPasswordView>(
    this.link.get('user') && this.link.get('token') ? 'form' : 'linkGone',
  );
  protected readonly reset = signal<ResetPasswordRequest>({
    userId: this.link.get('user') ?? '',
    token: this.link.get('token') ?? '',
    newPassword: '',
  });
  protected readonly resetForm = form(this.reset, (reset) => validateStandardSchema(reset, ResetPasswordBody), {
    submission: { action: () => this.resetPassword() },
  });

  protected readonly newPasswordErrorKey = computed(() => {
    const newPassword = this.resetForm.newPassword();
    if (!newPassword.touched() || !newPassword.invalid()) {
      return null;
    }
    return newPassword.value() ? 'passwordReset.passwordTooShort' : 'passwordReset.passwordRequired';
  });
  protected readonly resetErrorKey = computed(() => {
    const error = this.resetForm().errors()[0];
    return error ? `passwordReset.${error.kind}` : null;
  });

  protected goToLogin() {
    void this.router.navigateByUrl('/login');
  }

  private async resetPassword() {
    try {
      await firstValueFrom(this.http.post('/api/auth/reset-password', this.reset()));
    } catch (error) {
      // A 400 here is a link altered into something that isn't one (a user that isn't an ID): it can't be used either.
      if (isStatus(error, HttpStatusCode.NotFound) || isStatus(error, HttpStatusCode.BadRequest)) {
        this.view.set('linkGone');
        return undefined;
      }
      const kind = requestErrorKind(error);
      return kind ? { kind } : undefined;
    }
    // Every device was logged out, this one too if it was logged in.
    this.auth.forgetCurrentUser();
    this.view.set('done');
    return undefined;
  }
}
