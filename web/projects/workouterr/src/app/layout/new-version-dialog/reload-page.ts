import { DOCUMENT } from '@angular/common';
import { inject, InjectionToken } from '@angular/core';

// Reloads the page, which loads the newest build: index.html is never cached and there is no service worker (project
// scope, Non-functional requirements → Old clients). A token so specs can replace it: jsdom's `location.reload` can be
// neither called nor spied on.
export const reloadPage = new InjectionToken<() => void>('reloadPage', {
  factory: () => {
    const document = inject(DOCUMENT);
    return () => document.location.reload();
  },
});
