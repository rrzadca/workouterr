import { Component, computed, inject, linkedSignal } from '@angular/core';
import { form, FormField, FormRoot, validateStandardSchema } from '@angular/forms/signals';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadCard, RadCardHeader } from '@rrzadca/radinf-ui/card';
import { RadFormField } from '@rrzadca/radinf-ui/form-field';
import { RadFormInputText } from '@rrzadca/radinf-ui/form-inputs/form-input-text';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { UpdateSettingsBody, updateSettingsRequestDisplayNameMax } from '@workouterr/api-client';
import { requestErrorKind } from '../../core/api/request-error';
import { AccountSettingsService } from './account-settings';

// Settings' profile card: the optional display name, saved with its button.
@Component({
  imports: [
    FormField,
    FormRoot,
    RadButton,
    RadCard,
    RadCardHeader,
    RadFormField,
    RadFormInputText,
    RadIcon,
    TranslocoDirective,
  ],
  selector: 'app-profile-card',
  templateUrl: './profile-card.html',
})
export class ProfileCard {
  private readonly accountSettings = inject(AccountSettingsService);

  private readonly settings = this.accountSettings.settings;
  // For the "too long" message: the contract's limit, so the text never repeats the number.
  protected readonly displayNameMaxLength = updateSettingsRequestDisplayNameMax;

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
    return displayName.touched() && displayName.invalid() ? 'displayNameTooLong' : null;
  });
  // The save's own error, set by `saveProfile()`; editing the name clears it.
  protected readonly profileErrorKey = computed(() => this.profileForm().errors()[0]?.kind ?? null);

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
