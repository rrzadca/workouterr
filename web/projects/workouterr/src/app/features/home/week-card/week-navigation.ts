import { httpResource } from '@angular/common/http';
import { computed, Injectable, linkedSignal, signal } from '@angular/core';
import { ListSessionsResponse } from '@workouterr/api-client';
import { localDay } from '../../../core/utils/format';
import { dayMs, mondayOf, weekRange } from './week';

// The week the start page's card shows, and its finished sessions from the API (project scope, Session tracking → the
// week card). Provided by `Home`, which waits for the first week; the card shows it and moves it.
// The card follows today until the user moves (`chosenMonday` null), so a page left open into a new week moves on to it;
// a week moved to stays shown, and only "current" follows the date. The date is read again when the page is shown
// again (the card's `visibilitychange`) and on every move.
@Injectable()
export class WeekNavigation {
  private readonly now = signal(new Date());
  // The Monday the user moved to; null while the card follows today.
  private readonly chosenMonday = signal<number | null>(null);
  readonly today = computed(() => localDay(this.now()));
  private readonly currentMonday = computed(() => mondayOf(this.today()));
  readonly monday = computed(() => this.chosenMonday() ?? this.currentMonday());
  readonly isCurrent = computed(() => this.monday() === this.currentMonday());
  // A new week cancels the request for the one left, so its answer never shows under the new week's dates.
  private readonly week = httpResource(() => ({ url: '/api/sessions', params: weekRange(this.monday()) }), {
    parse: ListSessionsResponse.parse,
  });
  readonly loading = computed(() => this.week.isLoading());
  // The shown week's sessions: none while it loads or when it can't be loaded (the card shows its days without them).
  readonly sessions = computed(() => (!this.week.isLoading() && this.week.hasValue() ? this.week.value() : []));
  // Whether the first week has answered or failed: once true, it stays so while later weeks load, as the page waits
  // only for the first. `linkedSignal` recomputes on each loading change, and keeps true once it was.
  readonly firstLoadDone = linkedSignal<boolean, boolean>({
    source: () => this.week.isLoading(),
    computation: (loading, previous) => previous?.value === true || !loading,
  }).asReadonly();

  previous() {
    this.updateNow();
    this.chosenMonday.set(this.monday() - 7 * dayMs);
  }

  next() {
    this.updateNow();
    if (this.isCurrent()) {
      return;
    }
    const monday = this.monday() + 7 * dayMs;
    // Back on the current week, the card follows today again.
    this.chosenMonday.set(monday >= this.currentMonday() ? null : monday);
  }

  thisWeek() {
    this.updateNow();
    this.chosenMonday.set(null);
  }

  // Reads the date again: the iPad may have kept the page open since another day.
  updateNow() {
    this.now.set(new Date());
  }

  // Asks for the shown week again, after it failed to load.
  reloadIfFailed() {
    if (this.week.error()) {
      this.week.reload();
    }
  }
}
