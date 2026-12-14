import { Component, inject, linkedSignal, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadCard, RadCardHeader } from '@rrzadca/radinf-ui/card';
import { RadFormInputSwitch } from '@rrzadca/radinf-ui/form-inputs/form-input-switch';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { StravaConnectionService, stravaRequestFailure } from './strava-connection';

// The Settings page's Strava card, in the preferences card's style: connect, the auto-upload switch, disconnect.
// Shown only when the server has Strava configured.
@Component({
  imports: [RadButton, RadCard, RadCardHeader, RadFormInputSwitch, RadIcon, TranslocoDirective],
  selector: 'app-strava-card',
  templateUrl: './strava-card.html',
})
export class StravaCard {
  private readonly stravaConnection = inject(StravaConnectionService);

  protected readonly status = this.stravaConnection.status;
  // The callback's outcome or the last action's failure: one message at a time.
  protected readonly notice = this.stravaConnection.notice;

  // The switch's own copy, so a failed save can flip it back.
  protected readonly autoUpload = linkedSignal(() =>
    this.status.hasValue() ? (this.status.value().connection?.autoUpload ?? true) : true,
  );
  protected readonly connecting = signal(false);
  protected readonly disconnecting = signal(false);

  // Leaves the app for Strava's page; the card is gone before the button could stop loading.
  protected async connect() {
    this.notice.set(null);
    this.connecting.set(true);
    try {
      await this.stravaConnection.connect();
    } catch (error) {
      this.connecting.set(false);
      this.showError(error);
    }
  }

  protected async saveAutoUpload(autoUpload: boolean) {
    this.notice.set(null);
    try {
      await this.stravaConnection.setAutoUpload(autoUpload);
    } catch (error) {
      this.autoUpload.set(!autoUpload);
      this.showError(error);
    }
  }

  protected async disconnect() {
    this.notice.set(null);
    this.disconnecting.set(true);
    try {
      await this.stravaConnection.disconnect();
    } catch (error) {
      this.showError(error);
    } finally {
      this.disconnecting.set(false);
    }
  }

  private showError(error: unknown) {
    this.notice.set(stravaRequestFailure(error));
  }
}
