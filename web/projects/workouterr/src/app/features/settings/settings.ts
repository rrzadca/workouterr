import { Component, computed, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import { AuthService } from '../../core/auth/auth';
import { SidebarToggle } from '../../layout/sidebar-toggle/sidebar-toggle';
import { AccountSettingsService } from './account-settings';
import { DeleteAccountCard } from './delete-account-card';
import { EmailCard } from './email-card';
import { ExportCard } from './export-card';
import { PasswordCard } from './password-card';
import { PreferencesCard } from './preferences-card';
import { ProfileCard } from './profile-card';
import { StravaCard } from './strava-card';

// The account's settings, a card each. A demo account has no email or password to change and expires by itself, so it
// gets no email, password or delete card (the API refuses their requests too).
@Component({
  imports: [
    DeleteAccountCard,
    EmailCard,
    ExportCard,
    PasswordCard,
    PreferencesCard,
    ProfileCard,
    RadButton,
    RadSpinner,
    SidebarToggle,
    StravaCard,
    TranslocoDirective,
  ],
  selector: 'app-settings',
  templateUrl: './settings.html',
})
export class Settings {
  private readonly accountSettings = inject(AccountSettingsService);
  private readonly auth = inject(AuthService);

  protected readonly settings = this.accountSettings.settings;
  protected readonly isDemo = computed(() => this.auth.currentUser()?.isDemo === true);

  protected retry() {
    this.settings.reload();
  }
}
