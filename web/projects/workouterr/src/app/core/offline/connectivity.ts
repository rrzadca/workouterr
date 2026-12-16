import { DOCUMENT, inject, Injectable, signal } from '@angular/core';

// Whether the API can be reached, as far as this device knows: the browser's `navigator.onLine` and its `online` /
// `offline` events, and what requests found out. The browser can say online while nothing gets through (a gym's Wi-Fi
// without internet), so a request that couldn't reach the API marks it unreachable, and one that got an answer marks it
// reachable again. Shown as the offline badge; its return to online sends what waits to be saved.
@Injectable({ providedIn: 'root' })
export class Connectivity {
  private readonly window = inject(DOCUMENT).defaultView;

  private readonly reachable = signal(this.window?.navigator.onLine ?? true);
  readonly online = this.reachable.asReadonly();

  constructor() {
    this.window?.addEventListener('online', () => this.reachable.set(true));
    this.window?.addEventListener('offline', () => this.reachable.set(false));
  }

  markReachable() {
    this.reachable.set(true);
  }

  markUnreachable() {
    this.reachable.set(false);
  }
}
