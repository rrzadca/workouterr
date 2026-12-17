import { DOCUMENT } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, inject, InjectionToken, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadCard, RadCardHeader } from '@rrzadca/radinf-ui/card';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { RadToast } from '@rrzadca/radinf-ui/toast';
import { firstValueFrom } from 'rxjs';
import { requestErrorKind } from '../../../core/api/request-error';

// The file name the API gives the export too (`ExportEndpoints.FileName`).
export const exportFileName = 'workouterr-export.zip';

// Hands a downloaded file to the browser, which saves it (Safari on the iPad asks where). A token so specs can replace
// it: jsdom has no object URLs and saves nothing.
export const saveFile = new InjectionToken<(file: Blob, fileName: string) => void>('saveFile', {
  factory: () => {
    const document = inject(DOCUMENT);
    return (file, fileName) => {
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      link.click();
      // Once the click has handed the file over; revoking at once can cancel the download in some browsers.
      setTimeout(() => URL.revokeObjectURL(url));
    };
  },
});

// Settings' "Your data" card: downloads every record of the account as a ZIP (`project-scope.md`, Accounts → Export
// all data). The request goes through `HttpClient` like every call, so it carries the client version header and a 401
// ends the login as anywhere else; the file is saved once it has arrived whole.
@Component({
  imports: [RadButton, RadCard, RadCardHeader, RadIcon, TranslocoDirective],
  selector: 'app-export-card',
  templateUrl: './export-card.html',
})
export class ExportCard {
  private readonly http = inject(HttpClient);
  private readonly save = inject(saveFile);
  private readonly toast = inject(RadToast);
  private readonly transloco = inject(TranslocoService);

  protected readonly exporting = signal(false);
  // Why the last export failed, as a key under `settings.export`.
  protected readonly errorKey = signal<string | null>(null);

  protected async exportData() {
    this.errorKey.set(null);
    this.exporting.set(true);
    try {
      const file = await firstValueFrom(this.http.get('/api/export', { responseType: 'blob' }));
      this.save(file, exportFileName);
      this.toast.show(this.transloco.translate('settings.export.saved', { fileName: exportFileName }), {
        variant: 'success',
      });
    } catch (error) {
      this.errorKey.set(requestErrorKind(error));
    } finally {
      this.exporting.set(false);
    }
  }
}
