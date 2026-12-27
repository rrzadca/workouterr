import { Component, computed, inject, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadCard, RadCardHeader } from '@rrzadca/radinf-ui/card';
import { RadDialog } from '@rrzadca/radinf-ui/dialog';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import type { GarminWeightImportFailure, GarminWeightImportResponse } from '@workouterr/api-client';
import { requestErrorKind, type RequestErrorKind } from '../../../core/api/request-error';
import { LanguageService } from '../../../core/i18n/language';
import { pluralKey } from '../../../core/utils/plural';
import { GarminService, weightImportFailure } from '../garmin';
import { ImportWeightsDialog, importWeightsDescriptionId } from '../import-weights-dialog/import-weights-dialog';

// The Settings page's Garmin card: the last sync, Sync now, why activities stopped arriving, and the import of the
// weights, which replaces the app's once the user confirms it. Rendered only for the
// account the owner connected on the server. Always open, unlike the Strava card, so a key that ended is seen.
@Component({
  imports: [RadButton, RadCard, RadCardHeader, RadIcon, TranslocoDirective],
  selector: 'app-garmin-card',
  templateUrl: './garmin-card.html',
})
export class GarminCard {
  private readonly garmin = inject(GarminService);
  private readonly dialog = inject(RadDialog);
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);

  protected readonly connection = computed(() =>
    this.garmin.status.hasValue() ? this.garmin.status.value().connection : null,
  );
  protected readonly syncing = signal(false);
  protected readonly requestFailure = signal<RequestErrorKind | null>(null);

  protected readonly importing = signal(false);
  protected readonly importFailure = signal<GarminWeightImportFailure | RequestErrorKind | null>(null);
  private readonly importResult = signal<GarminWeightImportResponse | null>(null);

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

  // "113 weights imported from Garmin.", and how many weighings were left out, if any.
  protected readonly importedText = computed(() => {
    const result = this.importResult();
    if (!result) {
      return null;
    }
    const language = this.languages.language();
    const count = (key: string, value: number) =>
      this.transloco.translate(pluralKey(`settings.garmin.weights.${key}`, value, language), {
        count: new Intl.NumberFormat(language).format(value),
      });
    const imported = count('imported', result.imported);
    return result.leftOut > 0 ? `${imported} ${count('leftOut', result.leftOut)}` : imported;
  });

  // The failed import's key under `settings`: the API's reasons under `garmin.weights.failures`.
  protected readonly importFailureKey = computed(() => {
    const failure = this.importFailure();
    return failure === null || failure === 'unreachable' || failure === 'serverError'
      ? failure
      : `garmin.weights.failures.${failure}`;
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

  protected confirmImport() {
    this.dialog
      .open<boolean>(ImportWeightsDialog, {
        role: 'alertdialog',
        size: 'sm',
        ariaDescribedby: importWeightsDescriptionId,
      })
      .closed.subscribe((confirmed) => {
        if (confirmed) {
          void this.importWeights();
        }
      });
  }

  private async importWeights() {
    this.importFailure.set(null);
    this.importResult.set(null);
    this.importing.set(true);
    try {
      this.importResult.set(await this.garmin.importWeights());
    } catch (error) {
      this.importFailure.set(weightImportFailure(error));
    } finally {
      this.importing.set(false);
    }
  }
}
