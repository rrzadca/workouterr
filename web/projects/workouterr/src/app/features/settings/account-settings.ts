import { HttpClient, httpResource } from '@angular/common/http';
import { effect, inject, Injectable } from '@angular/core';
import {
  CancelEmailChangeResponse,
  type ChangeEmailRequest,
  ChangeEmailResponse,
  type ChangePasswordRequest,
  GetSettingsResponse,
  type UpdateBodyDetailsRequest,
  UpdateBodyDetailsResponse,
  type UpdateSettingsRequest,
  UpdateSettingsResponse,
} from '@workouterr/api-client';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../core/auth/auth';
import { LanguageService } from '../../core/i18n/language';
import { type Theme, ThemeService } from '../../core/theme/theme';

// The logged-in account's settings (display name, theme, language, rest-timer sound, body details, pending email change), the same on
// every device. Loaded when someone logs in, and again when someone else does; every change goes to the API and comes
// back as the new settings.
@Injectable({ providedIn: 'root' })
export class AccountSettingsService {
  private readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);
  private readonly languages = inject(LanguageService);
  private readonly themes = inject(ThemeService);

  // The theme button's latest choice while it is being saved, else null. Plain fields, not signals: the effect below
  // must not run again when a save ends, or a failed save would bring back the account's older theme.
  private themeToSave: Theme | null = null;
  private savingTheme = false;

  // Nobody logged in, no request. Re-runs whenever the current user changes: a logout drops the settings, so the next
  // login (whoever it is) asks again.
  readonly settings = httpResource(() => (this.auth.currentUser() ? '/api/settings' : undefined), {
    parse: GetSettingsResponse.parse,
  });

  constructor() {
    // The account's theme wins over the device's copy, so a theme chosen on another device applies here after login.
    // Not while the button's choice is being saved: settings loaded meanwhile, or the answer to an earlier tap, hold a
    // theme older than the one on screen.
    effect(() => {
      if (this.settings.hasValue() && !this.savingTheme) {
        this.themes.useAccountTheme(this.settings.value().theme);
      }
    });
    // Likewise the account's language, chosen on any device, wins over this device's copy and the browser's. A text
    // that can't load (no connection) leaves the language as it was.
    effect(() => {
      if (this.settings.hasValue()) {
        this.languages.use(this.settings.value().language).catch(() => undefined);
      }
    });
  }

  // Sends only the given fields and keeps the settings the API answers with. Rejects with the HttpErrorResponse (or the
  // zod error for a response the contract doesn't allow), leaving the settings as they were.
  async update(changes: UpdateSettingsRequest) {
    const response = await firstValueFrom(this.http.patch('/api/settings', changes));
    this.settings.set(UpdateSettingsResponse.parse(response));
  }

  // The height, gender and year of birth: null clears one, where `update` would leave it. Rejects like `update`, with a
  // 400 that names the field for a value the API refuses.
  async updateBodyDetails(changes: UpdateBodyDetailsRequest) {
    const response = await firstValueFrom(this.http.patch('/api/settings/body-details', changes));
    this.settings.set(UpdateBodyDetailsResponse.parse(response));
  }

  // Asks to change the email: the API keeps the new address as pending and sends it a link. Rejects with the
  // HttpErrorResponse: 400 for a wrong password (on `password`) or an address it refuses (on `newEmail`), 429 after too
  // many attempts.
  async changeEmail(change: ChangeEmailRequest) {
    const response = await firstValueFrom(this.http.post('/api/account/email', change));
    this.settings.set(ChangeEmailResponse.parse(response));
  }

  // Sends the pending address a new link. Rejects with the HttpErrorResponse: 429 after too many.
  async resendEmailChange() {
    await firstValueFrom(this.http.post('/api/account/email/resend', null));
  }

  // Drops the pending address; its links stop working.
  async cancelEmailChange() {
    const response = await firstValueFrom(this.http.delete('/api/account/email'));
    this.settings.set(CancelEmailChangeResponse.parse(response));
  }

  // This device stays logged in, every other one is logged out. Rejects with the HttpErrorResponse: 400 for a wrong
  // current password (on `currentPassword`), 429 after too many failed attempts.
  async changePassword(change: ChangePasswordRequest) {
    await firstValueFrom(this.http.post('/api/account/password', change));
  }

  // The theme button's choice, already applied on this device. One save at a time: taps during a save only change what
  // is sent next, so the account ends with the last tap whatever order the API handles them in. A failed save only
  // means other devices don't get it; this one keeps it, until the account's theme comes back on the next load.
  async saveTheme(theme: Theme) {
    this.themeToSave = theme;
    if (this.savingTheme) {
      return;
    }
    this.savingTheme = true;
    try {
      let sentTheme: Theme | null = null;
      while (this.themeToSave !== sentTheme) {
        sentTheme = this.themeToSave;
        await this.update({ theme: sentTheme });
      }
    } catch {
      // No connection or API down: nothing to show, the theme already switched.
    } finally {
      this.themeToSave = null;
      this.savingTheme = false;
    }
  }
}
