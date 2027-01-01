import { DOCUMENT } from '@angular/common';
import { Component, computed, effect, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import type { GarminEarlierRecordingsFailure, GarminEarlierRecordingsResponse } from '@workouterr/api-client';
import type { RequestErrorKind } from '../../../core/api/request-error';
import { LanguageService } from '../../../core/i18n/language';
import { pluralKey } from '../../../core/utils/plural';
import { earlierRecordingsFailure, GarminService } from '../garmin';

// A round of the API's downloads comes every 10 minutes, so more often would show nothing new.
const refreshMs = 60_000;

// The Garmin card's "Maps and charts of earlier activities": a button that has the API find the Strava archive's
// activities in Garmin, and, while it downloads their files in the background, how far it is.
@Component({
  host: { '(document:visibilitychange)': 'visibilityChanged()' },
  imports: [RadButton, RadIcon, TranslocoDirective],
  selector: 'app-earlier-recordings-section',
  templateUrl: './earlier-recordings-section.html',
})
export class EarlierRecordingsSection {
  private readonly document = inject(DOCUMENT);
  private readonly garmin = inject(GarminService);
  private readonly languages = inject(LanguageService);

  readonly recordings = input.required<GarminEarlierRecordingsResponse>();

  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  private readonly isPageVisible = signal(!this.document.hidden);

  protected readonly starting = signal(false);
  protected readonly failure = signal<GarminEarlierRecordingsFailure | RequestErrorKind | null>(null);
  // Only after a start: it isn't stored, so a page loaded later just has the button.
  protected readonly noneFound = signal(false);

  protected readonly isWaiting = computed(() => this.recordings().waiting > 0);
  // A boolean of its own, so that a new count doesn't start the minute again.
  private readonly isRefreshing = computed(() => this.isWaiting() && this.isPageVisible());

  // The counts as the user's language writes them.
  protected readonly counts = computed(() => {
    const numbers = new Intl.NumberFormat(this.languages.language());
    const { archiveActivities, inGarmin, stored, givenUp } = this.recordings();
    return {
      archiveActivities: numbers.format(archiveActivities),
      inGarmin: numbers.format(inGarmin),
      stored: numbers.format(stored),
      givenUp: numbers.format(givenUp),
    };
  });
  protected readonly progressKey = computed(() =>
    pluralKey('garmin.earlierRecordings.progress', this.recordings().inGarmin, this.languages.language()),
  );
  protected readonly pausedUntil = computed(() => {
    const pausedUntil = this.recordings().pausedUntil;
    return pausedUntil
      ? new Intl.DateTimeFormat(this.languages.language(), { dateStyle: 'medium', timeStyle: 'short' }).format(
          new Date(pausedUntil),
        )
      : null;
  });

  // A key under `settings`: the API's reasons under `garmin.earlierRecordings.failures`.
  protected readonly failureKey = computed(() => {
    const failure = this.failure();
    return failure === null || failure === 'unreachable' || failure === 'serverError'
      ? failure
      : `garmin.earlierRecordings.failures.${failure}`;
  });

  constructor() {
    effect((onCleanup) => {
      if (this.isRefreshing()) {
        const interval = setInterval(() => void this.garmin.refresh(), refreshMs);
        onCleanup(() => clearInterval(interval));
      }
    });
  }

  protected visibilityChanged() {
    this.isPageVisible.set(!this.document.hidden);
    // What is on screen can be hours old.
    if (this.isRefreshing()) {
      void this.garmin.refresh();
    }
  }

  protected async start() {
    this.failure.set(null);
    this.noneFound.set(false);
    this.starting.set(true);
    try {
      const recordings = await this.garmin.startEarlierRecordings();
      this.noneFound.set(recordings?.inGarmin === 0);
      if (recordings && recordings.waiting > 0) {
        // The button goes, and the focus on it would be lost.
        this.heading().nativeElement.focus();
      }
    } catch (error) {
      this.failure.set(earlierRecordingsFailure(error));
    } finally {
      this.starting.set(false);
    }
  }
}
