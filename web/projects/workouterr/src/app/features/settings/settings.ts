import { Component, computed, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import { AuthService } from '../../core/auth/auth';
import { PageLayout } from '../../layout/page-layout/page-layout';
import { AccountSettingsService } from './account-settings';
import { BodyDetailsCard } from './body-details-card/body-details-card';
import { DeleteAccountCard } from './delete-account-card/delete-account-card';
import { ExportCard } from './export-card/export-card';
import { GarminCard } from './garmin-card/garmin-card';
import { PasswordCard } from './password-card/password-card';
import { PreferencesCard } from './preferences-card/preferences-card';
import { StravaCard } from './strava-card/strava-card';

// The account's settings, in cards. A demo account has no email or password to change and expires by itself, so it gets
// no password or delete card, and no email in the preferences (the API refuses their requests too).
// `/settings#body-details` opens that card: the links for a missing height or resting heart rate lead there.
@Component({
  imports: [
    BodyDetailsCard,
    DeleteAccountCard,
    ExportCard,
    GarminCard,
    PageLayout,
    PasswordCard,
    PreferencesCard,
    RadButton,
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

  protected readonly isAboutBodyDetails = inject(ActivatedRoute).snapshot.fragment === 'body-details';

  protected readonly settings = this.accountSettings.settings;
  protected readonly isDemo = computed(() => this.auth.currentUser()?.isDemo === true);

  protected retry() {
    this.settings.reload();
  }
}
