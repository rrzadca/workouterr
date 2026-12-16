import { HttpStatusCode, httpResource } from '@angular/common/http';
import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { form, FormField, FormRoot, readonly, validate, validateStandardSchema } from '@angular/forms/signals';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { GetInviteResponse, RegisterBody, registerRequestPasswordMin } from '@workouterr/api-client';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadFormField } from '@rrzadca/radinf-ui/form-field';
import { RadFormInputCheckbox } from '@rrzadca/radinf-ui/form-inputs/form-input-checkbox';
import { RadFormInputText } from '@rrzadca/radinf-ui/form-inputs/form-input-text';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import { isStatus, requestErrorKind, type RequestErrorKind } from '../../core/api/request-error';
import { LanguageService } from '../../core/i18n/language';
import { AuthService } from '../../core/auth/auth';
import { AuthLayout } from '../../layout/auth-layout/auth-layout';
import { legalVersion } from '../legal/legal-details';

// The form's fields as the page holds them: the text inputs' strings and the terms checkbox.
interface Registration {
  email: string;
  password: string;
  displayName: string;
  inviteToken: string;
  acceptedTerms: boolean;
}

// What the page shows: the invite being looked up, the form, an invite that can't be used (unknown, used, expired,
// replaced: the API never says which), or a failed lookup to try again with its message's key.
type RegisterView =
  | { kind: 'loading' }
  | { kind: 'form' }
  | { kind: 'inviteGone' }
  | { kind: 'lookupFailed'; errorKey: `register.${RequestErrorKind}` };

// Registration through an invite: the link in the invite email opens /register?invite=<token>. The invite's email is
// filled in and locked, and the terms and privacy policy must be accepted (their links open in a new tab, so the form
// keeps what was typed); a successful registration logs the new user in and opens the start page.
@Component({
  imports: [
    AuthLayout,
    FormField,
    FormRoot,
    RadButton,
    RadFormField,
    RadFormInputCheckbox,
    RadFormInputText,
    RadIcon,
    RadSpinner,
    RouterLink,
    TranslocoDirective,
  ],
  selector: 'app-register',
  templateUrl: './register.html',
})
export class Register {
  private readonly auth = inject(AuthService);
  private readonly languages = inject(LanguageService);
  private readonly router = inject(Router);

  private readonly inviteToken = inject(ActivatedRoute).snapshot.queryParamMap.get('invite');
  // For the password's hint and message: the contract's limit, so the text never repeats a number.
  protected readonly passwordMin = registerRequestPasswordMin;

  // Set when the registration itself answers that the invite is gone (redeemed in another tab, replaced meanwhile).
  private readonly inviteGoneOnSubmit = signal(false);

  protected readonly invite = httpResource(
    () => (this.inviteToken ? `/api/auth/invites/${encodeURIComponent(this.inviteToken)}` : undefined),
    { parse: GetInviteResponse.parse },
  );

  protected readonly view = computed<RegisterView>(() => {
    if (!this.inviteToken || this.inviteGoneOnSubmit()) {
      return { kind: 'inviteGone' };
    }
    const error = this.invite.error();
    if (error) {
      return isStatus(error, HttpStatusCode.NotFound)
        ? { kind: 'inviteGone' }
        : { kind: 'lookupFailed', errorKey: `register.${requestErrorKind(error) ?? 'serverError'}` };
    }
    return { kind: this.invite.hasValue() ? 'form' : 'loading' };
  });

  // Starts again from the invite's email whenever it (re)loads.
  protected readonly registration = linkedSignal<Registration>(() => ({
    email: this.invite.hasValue() ? this.invite.value().email : '',
    password: '',
    displayName: '',
    inviteToken: this.inviteToken ?? '',
    acceptedTerms: false,
  }));
  // The limits come from the contract: RegisterBody is the zod schema generated from the API's RegisterRequest.
  protected readonly registerForm = form(
    this.registration,
    (registration) => {
      validateStandardSchema(registration, RegisterBody);
      // The invite's address: it proved the address, so it can't be changed.
      readonly(registration.email);
      // The terms and privacy policy must be accepted: the API stores which version was.
      validate(registration.acceptedTerms, ({ value }) => (value() ? null : { kind: 'termsRequired' }));
    },
    { submission: { action: () => this.register() } },
  );

  // Each field's message once it is touched and invalid, as on the login page. The display name's only rule is its
  // length; the password's are "not empty" and its minimum length.
  protected readonly displayNameErrorKey = computed(() => {
    const displayName = this.registerForm.displayName();
    return displayName.touched() && displayName.invalid() ? 'register.displayNameTooLong' : null;
  });
  protected readonly passwordErrorKey = computed(() => {
    const password = this.registerForm.password();
    if (!password.touched() || !password.invalid()) {
      return null;
    }
    return password.value() ? 'register.passwordTooShort' : 'register.passwordRequired';
  });
  protected readonly termsErrorKey = computed(() => {
    const acceptedTerms = this.registerForm.acceptedTerms();
    return acceptedTerms.touched() && acceptedTerms.invalid() ? 'register.termsRequired' : null;
  });
  // The registration's own errors, set by `register()`; editing a field clears them.
  protected readonly registerErrorKey = computed(() => {
    const error = this.registerForm().errors()[0];
    return error ? `register.${error.kind}` : null;
  });

  protected goToLogin() {
    void this.router.navigateByUrl('/login');
  }

  protected tryAgain() {
    this.invite.reload();
  }

  // Runs only when the form is valid. A returned error goes on the form, where `registerErrorKey` shows it.
  private async register() {
    try {
      // The language on screen, for a registration without an invite; an invite's own language wins.
      const { email, password, displayName, inviteToken } = this.registration();
      await this.auth.register({
        email,
        password,
        displayName,
        inviteToken,
        language: this.languages.language(),
        // The box is ticked (the form can't be sent otherwise): the version of the texts it links to.
        acceptedTermsVersion: legalVersion,
      });
    } catch (error) {
      if (isStatus(error, HttpStatusCode.NotFound)) {
        this.inviteGoneOnSubmit.set(true);
        return undefined;
      }
      const kind = isStatus(error, HttpStatusCode.TooManyRequests) ? 'tooManyAttempts' : requestErrorKind(error);
      return kind ? { kind } : undefined;
    }
    await this.router.navigateByUrl('/');
    return undefined;
  }
}
