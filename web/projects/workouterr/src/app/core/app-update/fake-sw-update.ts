import type { Provider } from '@angular/core';
import { SwUpdate, type UnrecoverableStateEvent, type VersionEvent } from '@angular/service-worker';
import { Subject } from 'rxjs';

// For specs: a service worker that is on, whose news the spec sends (`announceReady`, `announceUnrecoverable`) and
// whose update checks it counts. Specs that don't care about it provide the real one switched off instead
// (`provideServiceWorker('ngsw-worker.js', { enabled: false })`).
export class FakeSwUpdate {
  readonly isEnabled = true;
  readonly versionUpdates = new Subject<VersionEvent>();
  readonly unrecoverable = new Subject<UnrecoverableStateEvent>();
  updateChecks = 0;

  checkForUpdate() {
    this.updateChecks++;
    return Promise.resolve(true);
  }

  // The worker has downloaded a new build.
  announceReady() {
    this.versionUpdates.next({
      type: 'VERSION_READY',
      currentVersion: { hash: 'current' },
      latestVersion: { hash: 'latest' },
    });
  }

  // The worker can no longer serve this build.
  announceUnrecoverable() {
    this.unrecoverable.next({ type: 'UNRECOVERABLE_STATE', reason: 'A file of this build is gone.' });
  }
}

export function provideFakeSwUpdate(fake: FakeSwUpdate): Provider {
  return { provide: SwUpdate, useValue: fake };
}
