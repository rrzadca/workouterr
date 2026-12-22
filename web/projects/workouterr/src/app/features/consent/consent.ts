import { Component, computed, inject, signal } from '@angular/core';
import { form, FormField, FormRoot, validate } from '@angular/forms/signals';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadFormInputCheckbox } from '@rrzadca/radinf-ui/form-inputs/form-input-checkbox';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { requestErrorKind, type RequestErrorKind } from '../../core/api/request-error';
import { AuthService } from '../../core/auth/auth';
import { LanguageService } from '../../core/i18n/language';
import { AuthLayout } from '../../layout/auth-layout/auth-layout';
import { legalVersion } from '../legal/legal-details';

// The two boxes, both required: accepting the terms and the privacy policy, and the explicit consent to processing
// workout data and body measures, kept apart from the contract (GDPR Article 9(2)(a); spec 061, decision Q3).
interface ConsentChoices {
  terms: boolean;
  workoutData: boolean;
}

// After login, before anything else, for an account that hasn't accepted the texts this build shows (`requireConsent`,
// `isConsentDue`). Outside the shell, so none of the user's data loads before consent. It doesn't load the account's
// settings either: the page shows the device's language, and the account's applies from the next page (plan 061,
// decision Q1).
@Component({
  imports: [AuthLayout, FormField, FormRoot, RadButton, RadFormInputCheckbox, RadIcon, TranslocoDirective],
  selector: 'app-consent',
  templateUrl: './consent.html',
})
export class Consent {
  private readonly auth = inject(AuthService);
  private readonly languages = inject(LanguageService);
  private readonly router = inject(Router);

  // The page the guard turned away, to open once consent is given; the start page without one. `navigateByUrl` stays
  // inside the app, so whatever this holds can't send anyone elsewhere.
  private readonly next = inject(ActivatedRoute).snapshot.queryParamMap.get('next') ?? '/';

  protected readonly choices = signal<ConsentChoices>({ terms: false, workoutData: false });
  protected readonly consentForm = form(
    this.choices,
    (choices) => {
      validate(choices.terms, ({ value }) => (value() ? null : { kind: 'required' }));
      validate(choices.workoutData, ({ value }) => (value() ? null : { kind: 'required' }));
    },
    { submission: { action: () => this.accept() } },
  );

  // The failed acceptance's message, as a key; cleared by the next try.
  protected readonly errorKey = signal<`consent.${RequestErrorKind}` | null>(null);
  protected readonly loggingOut = signal(false);

  // A calendar date, so read and written in UTC, as on the legal pages.
  protected readonly effectiveDate = computed(() =>
    new Intl.DateTimeFormat(this.languages.language(), { dateStyle: 'long', timeZone: 'UTC' }).format(
      new Date(legalVersion),
    ),
  );

  // Runs only when both boxes are ticked. A failure keeps them ticked, so the next press tries again.
  private async accept() {
    this.errorKey.set(null);
    try {
      await this.auth.acceptTerms(legalVersion);
    } catch (error) {
      const kind = requestErrorKind(error);
      this.errorKey.set(kind ? `consent.${kind}` : null);
      return;
    }
    await this.router.navigateByUrl(this.next);
  }

  protected async logOut() {
    this.loggingOut.set(true);
    try {
      await this.auth.logout();
    } catch (error) {
      const kind = requestErrorKind(error);
      this.errorKey.set(kind ? `consent.${kind}` : null);
    } finally {
      this.loggingOut.set(false);
    }
  }
}
