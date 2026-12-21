import { Component, computed, inject, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadDialog } from '@rrzadca/radinf-ui/dialog';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { requestErrorKind } from '../../../core/api/request-error';
import { LanguageService } from '../../../core/i18n/language';
import { pluralKey } from '../../../core/utils/plural';
import {
  DeleteStravaArchiveDialog,
  deleteStravaArchiveDescriptionId,
  type DeleteStravaArchiveDialogData,
} from '../delete-strava-archive-dialog/delete-strava-archive-dialog';
import {
  type ArchiveImportFailure,
  archiveImportFailure,
  maxArchiveFileBytes,
  StravaArchiveService,
} from '../strava-archive';

// The Strava card's "Activity archive" section: the user picks the archive's activities.csv, the API imports it, and
// the section shows the last import and offers to delete what was imported. Not rendered for a demo user (the card
// leaves it out).
@Component({
  imports: [RadButton, RadIcon, TranslocoDirective],
  selector: 'app-strava-archive-section',
  templateUrl: './strava-archive-section.html',
})
export class StravaArchiveSection {
  private readonly stravaArchive = inject(StravaArchiveService);
  private readonly dialog = inject(RadDialog);
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);

  // The picker's filter: bound, as the lint keeps literal text out of templates.
  protected readonly accept = '.csv,text/csv';
  protected readonly limitMegabytes = maxArchiveFileBytes / (1024 * 1024);

  protected readonly archive = this.stravaArchive.archive;
  protected readonly importing = signal(false);
  protected readonly deleting = signal(false);
  protected readonly failure = signal<ArchiveImportFailure | null>(null);

  // "Last import 21 Dec 2026: 1,030 new, 2 updated, 1 removed.", in the user's language.
  protected readonly lastImportText = computed(() => {
    const lastImport = this.archive.hasValue() ? this.archive.value().lastImport : null;
    if (!lastImport) {
      return null;
    }
    const language = this.languages.language();
    const count = (key: string, value: number) =>
      this.transloco.translate(pluralKey(`settings.strava.archive.${key}`, value, language), {
        count: new Intl.NumberFormat(language).format(value),
      });
    return this.transloco.translate('settings.strava.archive.lastImport', {
      date: new Intl.DateTimeFormat(language, { dateStyle: 'medium' }).format(new Date(lastImport.importedAt)),
      added: count('added', lastImport.added),
      updated: count('updated', lastImport.updated),
      removed: count('removed', lastImport.removed),
    });
  });

  // The failure's translation key under `settings.strava`: the API's reasons under `archive.failures`, a failed
  // request under the card's `notices`.
  protected readonly failureKey = computed(() => {
    const failure = this.failure();
    if (!failure) {
      return null;
    }
    return failure.reason === 'unreachable' || failure.reason === 'serverError'
      ? `notices.${failure.reason}`
      : `archive.failures.${failure.reason}`;
  });

  // The picker's change: the file goes once; the input is cleared so the same file can be picked again.
  protected async picked(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) {
      return;
    }
    this.failure.set(null);
    if (file.size > maxArchiveFileBytes) {
      this.failure.set({ reason: 'TOO_LARGE', row: null });
      return;
    }
    this.importing.set(true);
    try {
      await this.stravaArchive.import(file, Intl.DateTimeFormat().resolvedOptions().timeZone);
    } catch (error) {
      this.failure.set(archiveImportFailure(error));
    } finally {
      this.importing.set(false);
    }
  }

  protected confirmDelete() {
    const activityCount = this.archive.hasValue() ? this.archive.value().activityCount : 0;
    this.dialog
      .open<boolean, DeleteStravaArchiveDialogData>(DeleteStravaArchiveDialog, {
        data: { activityCount },
        role: 'alertdialog',
        size: 'sm',
        ariaDescribedby: deleteStravaArchiveDescriptionId,
      })
      .closed.subscribe((confirmed) => {
        if (confirmed) {
          void this.deleteAll();
        }
      });
  }

  private async deleteAll() {
    this.failure.set(null);
    this.deleting.set(true);
    try {
      await this.stravaArchive.deleteAll();
    } catch (error) {
      const kind = requestErrorKind(error);
      this.failure.set(kind ? { reason: kind, row: null } : null);
    } finally {
      this.deleting.set(false);
    }
  }
}
