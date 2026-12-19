// Retires the service worker the offline support installed (project scope, Non-functional requirements → Old
// clients). A copy of Angular's `@angular/service-worker/safety-worker.js`, served at the old worker's URL: the browser
// checks that URL on every load, installs this worker in place of the old one, and this worker deletes the old one's
// caches and unregisters itself, so the next load comes from the server. Keep it until no device can still hold the old
// worker; it does nothing on a device that never had one, as nothing registers it.

/**
 * @license
 * Copyright Google LLC All Rights Reserved.
 *
 * Use of this source code is governed by an MIT-style license that can be
 * found in the LICENSE file at https://angular.dev/license
 */

// tslint:disable:no-console

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());

  event.waitUntil(
    self.registration.unregister().then(() => {
      console.log('NGSW Safety Worker - unregistered old service worker');
    }),
  );

  event.waitUntil(
    caches.keys().then((cacheNames) => {
      const ngswCacheNames = cacheNames.filter((name) => /^ngsw:/.test(name));
      return Promise.all(ngswCacheNames.map((name) => caches.delete(name)));
    }),
  );
});
