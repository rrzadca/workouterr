import { computed, DestroyRef, DOCUMENT, inject, Injectable, signal } from '@angular/core';
import * as zod from 'zod';
import { AccountSettingsService } from '../settings/account-settings';
import { RestSound } from './rest-sound';

// What +15 s / −15 s add to or take from the rest in progress.
export const restAdjustSeconds = 15;
// The rest of an exercise with no routine entry to take it from (its entry removed from the routine since): the routine
// editor's default.
export const defaultRestSeconds = 90;
// How often the countdown on screen is brought up to date. Under a second, so the seconds change on time.
export const restTickMs = 250;

const storageKey = 'workouterr.restTimer';

// The rest in progress: when it ends (epoch milliseconds) and how long it is, for the progress bar. The end time is the
// state, never a count of ticks: timers stop while the tab is hidden or the iPad locked, the clock doesn't.
const Rest = zod.object({ sessionId: zod.string(), endsAt: zod.number(), totalSeconds: zod.number() });
export type Rest = zod.infer<typeof Rest>;

// The rest timer of the live session (project scope, Session tracking → Rest timer). Logging a set starts it (again,
// when it runs). At zero it shows the full-screen cue and plays the sound, if the account has it on; skip ends it
// without either. Kept on this device only: in memory, and in localStorage so a reload (Safari reloads a tab it
// dropped in the background) finds it running.
@Injectable({ providedIn: 'root' })
export class RestTimer {
  private readonly document = inject(DOCUMENT);
  private readonly settings = inject(AccountSettingsService);
  private readonly sound = inject(RestSound);

  private ticker: ReturnType<typeof setInterval> | undefined;

  private readonly current = signal<Rest | null>(null);
  readonly rest = this.current.asReadonly();
  // The moment the countdown was last brought up to date.
  private readonly now = signal(Date.now());
  // Whole seconds left, rounded up: the screen shows 0:00 only when the rest is over.
  readonly remainingSeconds = computed(() => {
    const rest = this.current();
    return rest ? Math.max(0, Math.ceil((rest.endsAt - this.now()) / 1000)) : 0;
  });
  // The full-screen cue, shown from the rest's end until it is dismissed.
  readonly cueShown = signal(false);
  // Whether the end of a rest plays the sound: on until the account's settings say otherwise.
  readonly soundOn = computed(() =>
    this.settings.settings.hasValue() ? this.settings.settings.value().restTimerSound : true,
  );

  constructor() {
    this.restore();
    // Back from a hidden tab: the timers were held back meanwhile, so the end may have passed already.
    const onVisibilityChange = () => {
      if (this.document.visibilityState === 'visible') {
        this.update();
      }
    };
    this.document.addEventListener('visibilitychange', onVisibilityChange);
    inject(DestroyRef).onDestroy(() => {
      this.document.removeEventListener('visibilitychange', onVisibilityChange);
      clearInterval(this.ticker);
    });
  }

  // Starts a rest of the given length for the session, replacing one in progress. Called from the tap that logged the
  // set, which also lets the sound play later (see RestSound). No rest (0 s) only ends the one in progress.
  start(sessionId: string, seconds: number) {
    this.cueShown.set(false);
    if (seconds <= 0) {
      this.end();
      return;
    }
    this.sound.prepare();
    this.set({ sessionId, endsAt: Date.now() + seconds * 1000, totalSeconds: seconds });
    this.update();
  }

  // +15 s / −15 s: this rest only, never the routine. Taken past zero, the rest is over (with the cue).
  adjust(seconds: number) {
    const rest = this.current();
    if (!rest) {
      return;
    }
    this.set({ ...rest, endsAt: rest.endsAt + seconds * 1000, totalSeconds: Math.max(1, rest.totalSeconds + seconds) });
    this.update();
  }

  // Ends the rest early: no cue, no sound.
  skip() {
    this.end();
  }

  dismissCue() {
    this.cueShown.set(false);
  }

  // Drops a rest that belongs to another session (or to none): the one in progress was discarded or finished meanwhile.
  keepOnlyFor(sessionId: string | null) {
    if (this.current() && this.current()?.sessionId !== sessionId) {
      this.cueShown.set(false);
      this.end();
    }
  }

  // Brings the countdown up to date and ends the rest once its end has passed.
  private update() {
    this.now.set(Date.now());
    const rest = this.current();
    if (!rest) {
      return;
    }
    if (rest.endsAt <= this.now()) {
      this.end();
      this.cueShown.set(true);
      if (this.soundOn()) {
        this.sound.play();
      }
    } else if (this.ticker === undefined) {
      this.ticker = setInterval(() => this.update(), restTickMs);
    }
  }

  private end() {
    clearInterval(this.ticker);
    this.ticker = undefined;
    this.set(null);
  }

  private set(rest: Rest | null) {
    this.current.set(rest);
    try {
      if (rest) {
        localStorage.setItem(storageKey, JSON.stringify(rest));
      } else {
        localStorage.removeItem(storageKey);
      }
    } catch {
      // Storage full or blocked (private browsing): the timer still runs in memory.
    }
  }

  // A rest still running when the page was reloaded carries on; one that ended meanwhile is dropped without a cue,
  // since nobody knows how long ago it ended.
  private restore() {
    let stored: Rest | null = null;
    try {
      stored = Rest.parse(JSON.parse(localStorage.getItem(storageKey) ?? 'null'));
    } catch {
      // Nothing stored, or something that isn't a rest.
    }
    if (stored && stored.endsAt > Date.now()) {
      this.current.set(stored);
      this.update();
    } else {
      this.set(null);
    }
  }
}
