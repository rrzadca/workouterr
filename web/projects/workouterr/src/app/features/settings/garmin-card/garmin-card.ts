import { Component, computed, DestroyRef, inject, linkedSignal, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadCard, RadCardHeader } from '@rrzadca/radinf-ui/card';
import { RadDialog } from '@rrzadca/radinf-ui/dialog';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { RadToast } from '@rrzadca/radinf-ui/toast';
import type { GarminWeightImportFailure, GarminWeightImportResponse } from '@workouterr/api-client';
import { requestErrorKind, type RequestErrorKind } from '../../../core/api/request-error';
import { LanguageService } from '../../../core/i18n/language';
import { pluralKey } from '../../../core/utils/plural';
import { EarlierRecordingsSection } from '../earlier-recordings-section/earlier-recordings-section';
import { GarminService, weightImportFailure } from '../garmin';
import { ImportWeightsDialog, importWeightsDescriptionId } from '../import-weights-dialog/import-weights-dialog';

// The Settings page's Garmin card: the last sync, Sync now, why activities stopped arriving, the import of the
// weights, which replaces the app's on the same days once the user confirms it, and the recordings of the Strava archive's
// activities. Rendered only for the
// account the owner connected on the server. Collapsed at first, it opens by itself for a problem, so a key that ended is seen.
@Component({
  imports: [EarlierRecordingsSection, RadButton, RadCard, RadCardHeader, RadIcon, TranslocoDirective],
  selector: 'app-garmin-card',
  templateUrl: './garmin-card.html',
})
export class GarminCard {
  private readonly garmin = inject(GarminService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = inject(RadDialog);
  private readonly languages = inject(LanguageService);
  private readonly toast = inject(RadToast);
  private readonly transloco = inject(TranslocoService);

  protected readonly connection = computed(() =>
    this.garmin.status.hasValue() ? this.garmin.status.value().connection : null,
  );
  protected readonly syncing = signal(false);
  protected readonly requestFailure = signal<RequestErrorKind | null>(null);

  protected readonly importing = signal(false);
  protected readonly importFailure = signal<GarminWeightImportFailure | RequestErrorKind | null>(null);

  // What is wrong with the connection itself, by the API's answer.
  private readonly connectionProblem = computed(() => {
    const connection = this.connection();
    if (connection?.needsNewKey) {
      return 'garmin.needsNewKey';
    }
    return connection?.lastSyncFailed ? 'garmin.syncFailed' : null;
  });
  // Opens for a problem, the first or another one; the same one read again changes nothing, so a card the user collapsed
  // stays so. It never collapses by itself. A sync or an import that fails opens it too (`sync`, `importWeights`).
  protected readonly expanded = linkedSignal<string | null, boolean>({
    source: this.connectionProblem,
    computation: (problem, previous) => problem !== null || (previous?.value ?? false),
  });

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
  protected readonly failureKey = computed(() => this.requestFailure() ?? this.connectionProblem());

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
    // Also when the sync before it had failed the same way, which is no change of the connection's problem.
    if (this.failureKey()) {
      this.expanded.set(true);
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

  // Its end is a toast, which shows on any page: the user may have left this one. A failure stays on the card instead,
  // while there is one.
  private async importWeights() {
    this.importFailure.set(null);
    this.importing.set(true);
    try {
      const result = await this.garmin.importWeights();
      this.toast.show(this.importedText(result), { variant: 'success' });
    } catch (error) {
      this.importFailure.set(weightImportFailure(error));
      const failureKey = this.importFailureKey();
      if (failureKey) {
        this.expanded.set(true);
      }
      if (this.destroyRef.destroyed && failureKey) {
        this.toast.show(this.transloco.translate(`settings.${failureKey}`), { variant: 'danger' });
      }
    } finally {
      this.importing.set(false);
    }
  }

  // "113 weights imported from Garmin.", and how many weighings were left out, if any.
  private importedText({ imported, leftOut }: GarminWeightImportResponse) {
    const language = this.languages.language();
    const count = (key: string, value: number) =>
      this.transloco.translate(pluralKey(`settings.garmin.weights.${key}`, value, language), {
        count: new Intl.NumberFormat(language).format(value),
      });
    const importedCount = count('imported', imported);
    return leftOut > 0 ? `${importedCount} ${count('leftOut', leftOut)}` : importedCount;
  }
}
