import { DestroyRef, DOCUMENT, inject, Injectable, signal } from '@angular/core';

// Keeps the screen on while a session is in progress (project scope, Session tracking → Rest timer), with the Screen
// Wake Lock API. The browser lets the lock go whenever the page is hidden (the iPad locked, another app opened), so it
// is asked for again when the page shows, and on the next tap when a request was refused.
@Injectable({ providedIn: 'root' })
export class ScreenWakeLock {
  private readonly document = inject(DOCUMENT);

  private wanted = false;
  private sentinel: WakeLockSentinel | null = null;
  private requesting = false;

  // Whether the screen is being kept on right now, for the session screen to say so.
  readonly held = signal(false);

  constructor() {
    const askAgain = () => void this.request();
    this.document.addEventListener('visibilitychange', askAgain);
    this.document.addEventListener('pointerdown', askAgain);
    inject(DestroyRef).onDestroy(() => {
      this.document.removeEventListener('visibilitychange', askAgain);
      this.document.removeEventListener('pointerdown', askAgain);
      this.release();
    });
  }

  keepAwake(on: boolean) {
    this.wanted = on;
    if (on) {
      void this.request();
    } else {
      this.release();
    }
  }

  private async request() {
    const wakeLock = this.document.defaultView?.navigator.wakeLock;
    if (!wakeLock || !this.wanted || this.sentinel || this.requesting || this.document.visibilityState !== 'visible') {
      return;
    }
    this.requesting = true;
    try {
      const sentinel = await wakeLock.request('screen');
      // No longer wanted while it was being asked for (the session ended meanwhile).
      if (!this.wanted) {
        void sentinel.release();
        return;
      }
      this.sentinel = sentinel;
      this.held.set(true);
      sentinel.addEventListener('release', () => {
        if (this.sentinel === sentinel) {
          this.sentinel = null;
          this.held.set(false);
        }
      });
    } catch {
      // Refused (low battery, the page not active yet): asked again on the next tap or when the page shows.
    } finally {
      this.requesting = false;
    }
  }

  private release() {
    const sentinel = this.sentinel;
    this.sentinel = null;
    this.held.set(false);
    void sentinel?.release();
  }
}
