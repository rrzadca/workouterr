import { DOCUMENT } from '@angular/common';
import { inject, Injectable, InjectionToken, signal } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';
import { ClientVersionService } from '../api/client-version';

// Reloads the page. A token so specs can replace it: jsdom's `location.reload` can be neither called nor spied on.
export const reloadPage = new InjectionToken<() => void>('reloadPage', {
  factory: () => {
    const document = inject(DOCUMENT);
    return () => document.location.reload();
  },
});

// The app's new builds, through the service worker (project scope, Non-functional requirements → old clients). The
// worker serves the build it holds, also without a connection, and checks for a newer one on every load; once that one
// is downloaded, `updateReady` turns true and the start page offers a reload (never during a session). A worker that
// can no longer serve its build (a file it lost and the server no longer has) marks the build outdated, like a 426: the
// "new version" prompt then asks for the reload. In development the worker is off and nothing here happens.
@Injectable({ providedIn: 'root' })
export class AppUpdate {
  private readonly clientVersion = inject(ClientVersionService);
  private readonly reloadPage = inject(reloadPage);
  private readonly swUpdate = inject(SwUpdate);

  // Whether the reload has been offered this page load: "Later" means until the next load.
  private offered = false;

  private readonly ready = signal(false);
  readonly updateReady = this.ready.asReadonly();

  constructor() {
    if (this.swUpdate.isEnabled) {
      this.swUpdate.versionUpdates.subscribe((event) => {
        if (event.type === 'VERSION_READY') {
          this.ready.set(true);
        }
      });
      this.swUpdate.unrecoverable.subscribe(() => this.clientVersion.markOutdated());
    }
  }

  // Whether to offer the reload now: a new build is ready and it hasn't been offered yet. Counts as offered.
  takeOffer() {
    if (!this.ready() || this.offered) {
      return false;
    }
    this.offered = true;
    return true;
  }

  // Reloads into the newest build. A reload alone would open the build the worker holds, the old one when the worker
  // hasn't found the new one yet (a 426 can come before its check ends): it is asked to download the newest first. A
  // check that fails (no connection) still reloads, as the cached build works offline.
  async reload() {
    if (this.swUpdate.isEnabled) {
      try {
        await this.swUpdate.checkForUpdate();
      } catch {
        // Reloads into the build the worker holds.
      }
    }
    this.reloadPage();
  }
}
