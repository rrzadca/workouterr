import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { form, FormField, FormRoot, validateStandardSchema } from '@angular/forms/signals';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadCard, RadCardHeader } from '@rrzadca/radinf-ui/card';
import { RadFormField } from '@rrzadca/radinf-ui/form-field';
import { RadFormInputRadio, RadFormInputRadioGroup } from '@rrzadca/radinf-ui/form-inputs/form-input-radio';
import { RadFormInputSwitch } from '@rrzadca/radinf-ui/form-inputs/form-input-switch';
import { RadFormInputText } from '@rrzadca/radinf-ui/form-inputs/form-input-text';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import { UpdateSettingsBody, updateSettingsRequestDisplayNameMax } from '@workouterr/api-client';
import { requestErrorKind } from '../../core/api/request-error';
import { AuthService } from '../../core/auth/auth';
import { appLanguages, type Language, LanguageService } from '../../core/i18n/language';
import { AccountSettingsService } from './account-settings';
import { DeleteAccountCard } from './delete-account-card';
import { EmailCard } from './email-card';
import { ExportCard } from './export-card';
import { PasswordCard } from './password-card';
import { StravaCard } from './strava-card';
import { SidebarToggle } from '../../layout/sidebar-toggle/sidebar-toggle';

// The account's settings: the profile (display name), email and password, the preferences (language, rest-timer
// sound), Strava, the data export and deleting the account. The theme is the sidebar's sun / moon button, not a setting here.
// A demo account has no email or password to change and expires by itself, so it gets none of those three cards (the API
// refuses their requests too).
@Component({
  imports: [
    SidebarToggle,
    DeleteAccountCard,
    EmailCard,
    ExportCard,
    FormField,
    FormRoot,
    RadButton,
    RadCard,
    RadCardHeader,
    RadFormField,
    RadFormInputRadio,
    RadFormInputRadioGroup,
    RadFormInputSwitch,
    RadFormInputText,
    RadIcon,
    PasswordCard,
    RadSpinner,
    StravaCard,
    TranslocoDirective,
  ],
  selector: 'app-settings',
  templateUrl: './settings.html',
})
export class Settings {
  private readonly accountSettings = inject(AccountSettingsService);
  private readonly auth = inject(AuthService);
  private readonly languages = inject(LanguageService);

  protected readonly settings = this.accountSettings.settings;
  // For the "too long" message: the contract's limit, so the text never repeats the number.
  protected readonly displayNameMaxLength = updateSettingsRequestDisplayNameMax;
  protected readonly languageOptions = appLanguages;

  protected readonly isDemo = computed(() => this.auth.currentUser()?.isDemo === true);

  // The form starts from the saved name, and starts again from it after each save (the API's trimmed value).
  protected readonly profile = linkedSignal(() => ({
    displayName: this.settings.hasValue() ? (this.settings.value().displayName ?? '') : '',
  }));
  // The limit comes from the contract: UpdateSettingsBody is the zod schema of the API's UpdateSettingsRequest.
  protected readonly profileForm = form(
    this.profile,
    (profile) => validateStandardSchema(profile, UpdateSettingsBody),
    { submission: { action: () => this.saveProfile() } },
  );
  // Too long is the name's only rule: an empty name removes it.
  protected readonly displayNameErrorKey = computed(() => {
    const displayName = this.profileForm.displayName();
    return displayName.touched() && displayName.invalid() ? 'settings.displayNameTooLong' : null;
  });
  // The save's own error, set by `saveProfile()`; editing the name clears it.
  protected readonly profileErrorKey = computed(() => {
    const error = this.profileForm().errors()[0];
    return error ? `settings.${error.kind}` : null;
  });

  // The switch's own copy, so a failed save can flip it back.
  protected readonly restTimerSound = linkedSignal(() =>
    this.settings.hasValue() ? this.settings.value().restTimerSound : true,
  );
  protected readonly restTimerSoundErrorKey = signal<string | null>(null);

  // The switch's own copy of the language on screen, so a failed change can turn it back.
  protected readonly language = linkedSignal(() => this.languages.language());
  protected readonly languageErrorKey = signal<string | null>(null);

  protected retry() {
    this.settings.reload();
  }

  // The switch saves straight away, like the theme button; a failure turns it back and says why.
  protected async saveRestTimerSound(restTimerSound: boolean) {
    this.restTimerSoundErrorKey.set(null);
    try {
      await this.accountSettings.update({ restTimerSound });
    } catch (error) {
      this.restTimerSound.set(!restTimerSound);
      const kind = requestErrorKind(error);
      this.restTimerSoundErrorKey.set(kind ? `settings.${kind}` : null);
    }
  }

  // Switches the page at once (once the language's text has loaded), then saves the choice on the account, so every
  // device and every email follows it. A failure of either turns the page and the switch back and says why.
  protected async saveLanguage(language: Language | null) {
    const previous = this.languages.language();
    if (!language || language === previous) {
      return;
    }
    this.languageErrorKey.set(null);
    try {
      await this.languages.use(language);
      await this.accountSettings.update({ language });
    } catch (error) {
      this.language.set(previous);
      await this.languages.use(previous).catch(() => undefined);
      const kind = requestErrorKind(error);
      this.languageErrorKey.set(kind ? `settings.${kind}` : null);
    }
  }

  // Runs only when the form is valid. A returned error goes on the form, where `profileErrorKey` shows it.
  private async saveProfile() {
    try {
      await this.accountSettings.update({ displayName: this.profile().displayName });
    } catch (error) {
      const kind = requestErrorKind(error);
      return kind ? { kind } : undefined;
    }
    return undefined;
  }
}
