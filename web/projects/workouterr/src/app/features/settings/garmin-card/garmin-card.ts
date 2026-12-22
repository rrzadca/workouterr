import { Component, computed, inject, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadCard, RadCardHeader } from '@rrzadca/radinf-ui/card';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { requestErrorKind, type RequestErrorKind } from '../../../core/api/request-error';
import { LanguageService } from '../../../core/i18n/language';
import { GarminService } from '../garmin';

// The Settings page's Garmin card: the last sync, Sync now, and why activities stopped arriving. Rendered only for the
// account the owner connected on the server. Always open, unlike the Strava card, so a key that ended is seen.
@Component({
  imports: [RadButton, RadCard, RadCardHeader, RadIcon, TranslocoDirective],
  selector: 'app-garmin-card',
  templateUrl: './garmin-card.html',
})
export class GarminCard {
  private readonly garmin = inject(GarminService);
  private readonly languages = inject(LanguageService);

  protected readonly connection = computed(() =>
    this.garmin.status.hasValue() ? this.garmin.status.value().connection : null,
  );
  protected readonly syncing = signal(false);
  protected readonly requestFailure = signal<RequestErrorKind | null>(null);

  // "Dec 22, 2026, 4:10 PM", in the user's language and on this device's clock.
  protected readonly lastSync = computed(() => {
    const lastSyncedAt = this.connection()?.lastSyncedAt;
    return lastSyncedAt
      ? new Intl.DateTimeFormat(this.languages.language(), { dateStyle: 'medium', timeStyle: 'short' }).format(
          new Date(lastSyncedAt),
        )
      : null;
  });

  // One message at a time, as a key under `settings`: the request that failed, else the sync that did.
  protected readonly failureKey = computed(() => {
    const requestFailure = this.requestFailure();
    if (requestFailure) {
      return requestFailure;
    }
    const connection = this.connection();
    if (connection?.needsNewKey) {
      return 'garmin.needsNewKey';
    }
    return connection?.lastSyncFailed ? 'garmin.syncFailed' : null;
  });

  protected async sync() {
    this.requestFailure.set(null);
    this.syncing.set(true);
    try {
      await this.garmin.sync();
    } catch (error) {
      this.requestFailure.set(requestErrorKind(error));
    } finally {
      this.syncing.set(false);
    }
  }
}
