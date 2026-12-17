import { Component, inject, linkedSignal, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadCard, RadCardHeader } from '@rrzadca/radinf-ui/card';
import { RadFormInputRadio, RadFormInputRadioGroup } from '@rrzadca/radinf-ui/form-inputs/form-input-radio';
import { RadFormInputSwitch } from '@rrzadca/radinf-ui/form-inputs/form-input-switch';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { requestErrorKind } from '../../core/api/request-error';
import { appLanguages, type Language, LanguageService } from '../../core/i18n/language';
import { AccountSettingsService } from './account-settings';

// Settings' preferences card: the language and the rest-timer sound, each saved as soon as it is changed, and the
// weight unit (always kg). The theme is the sidebar's sun / moon button, not a setting here.
@Component({
  imports: [
    RadCard,
    RadCardHeader,
    RadFormInputRadio,
    RadFormInputRadioGroup,
    RadFormInputSwitch,
    RadIcon,
    TranslocoDirective,
  ],
  selector: 'app-preferences-card',
  templateUrl: './preferences-card.html',
})
export class PreferencesCard {
  private readonly accountSettings = inject(AccountSettingsService);
  private readonly languages = inject(LanguageService);

  private readonly settings = this.accountSettings.settings;
  protected readonly languageOptions = appLanguages;

  // The switch's own copy, so a failed save can flip it back.
  protected readonly restTimerSound = linkedSignal(() =>
    this.settings.hasValue() ? this.settings.value().restTimerSound : true,
  );
  protected readonly restTimerSoundErrorKey = signal<string | null>(null);

  // The switch's own copy of the language on screen, so a failed change can turn it back.
  protected readonly language = linkedSignal(() => this.languages.language());
  protected readonly languageErrorKey = signal<string | null>(null);

  // The switch saves straight away, like the theme button; a failure turns it back and says why.
  protected async saveRestTimerSound(restTimerSound: boolean) {
    this.restTimerSoundErrorKey.set(null);
    try {
      await this.accountSettings.update({ restTimerSound });
    } catch (error) {
      this.restTimerSound.set(!restTimerSound);
      this.restTimerSoundErrorKey.set(requestErrorKind(error));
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
      this.languageErrorKey.set(requestErrorKind(error));
    }
  }
}
