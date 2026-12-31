import { httpResource } from '@angular/common/http';
import { computed, inject, Injectable, linkedSignal, signal } from '@angular/core';
import { ListActivitiesResponse, ListSessionsResponse } from '@workouterr/api-client';
import { PageDate } from '../../../core/utils/page-date';
import { dayMs, mondayOf } from '../../../core/utils/week';
import { weekRange } from '../../week/week';

// The week the start page's card shows, and its finished sessions and stored activities from the API (project scope,
// Session tracking → the week card). Provided by `Home`, which waits for the first week; the card shows it and moves it.
// The card follows today until the user moves (`chosenMonday` null), so a page left open into a new week moves on to it;
// a week moved to stays shown, and only "current" follows the date. The date is the page's (`PageDate`), read again when
// the page is shown again and on every move.
@Injectable()
export class WeekNavigation {
  private readonly pageDate = inject(PageDate);
  // The Monday the user moved to; null while the card follows today.
  private readonly chosenMonday = signal<number | null>(null);
  readonly today = this.pageDate.today;
  private readonly currentMonday = computed(() => mondayOf(this.today()));
  readonly monday = computed(() => this.chosenMonday() ?? this.currentMonday());
  readonly isCurrent = computed(() => this.monday() === this.currentMonday());
  // The week's two lists, asked for together. A new week cancels the requests for the one left, so its answers never
  // show under the new week's dates.
  private readonly weekSessions = httpResource(() => ({ url: '/api/sessions', params: weekRange(this.monday()) }), {
    parse: ListSessionsResponse.parse,
  });
  private readonly weekActivities = httpResource(() => ({ url: '/api/activities', params: weekRange(this.monday()) }), {
    parse: ListActivitiesResponse.parse,
  });
  // Until both have answered or failed: the card shows them together, so its entries don't jump.
  readonly loading = computed(() => this.weekSessions.isLoading() || this.weekActivities.isLoading());
  // A week not shown yet, unlike the shown one asked for again.
  private readonly isNewWeekLoading = computed(
    () => this.weekSessions.status() === 'loading' || this.weekActivities.status() === 'loading',
  );
  // The shown week's sessions and activities: none while a new week loads, and none of the one that can't be loaded (the
  // card still shows the other). They stay while the same week is asked for again.
  readonly sessions = computed(() =>
    !this.isNewWeekLoading() && this.weekSessions.hasValue() ? this.weekSessions.value() : [],
  );
  readonly activities = computed(() =>
    !this.isNewWeekLoading() && this.weekActivities.hasValue() ? this.weekActivities.value() : [],
  );
  // Whether the first week has loaded: once true, it stays so while later weeks load, as the page waits only for the
  // first. `linkedSignal` recomputes on each loading change, and keeps true once it was.
  readonly firstLoadDone = linkedSignal<boolean, boolean>({
    source: this.loading,
    computation: (loading, previous) => previous?.value === true || !loading,
  }).asReadonly();

  previous() {
    this.pageDate.readAgain();
    this.chosenMonday.set(this.monday() - 7 * dayMs);
  }

  next() {
    this.pageDate.readAgain();
    if (this.isCurrent()) {
      return;
    }
    const monday = this.monday() + 7 * dayMs;
    // Back on the current week, the card follows today again.
    this.chosenMonday.set(monday >= this.currentMonday() ? null : monday);
  }

  thisWeek() {
    this.pageDate.readAgain();
    this.chosenMonday.set(null);
  }

  // Asks for the shown week again: what was done in it changed.
  reload() {
    this.weekSessions.reload();
    this.weekActivities.reload();
  }

  // Asks again for what failed to load of the shown week.
  reloadIfFailed() {
    for (const list of [this.weekSessions, this.weekActivities]) {
      if (list.error()) {
        list.reload();
      }
    }
  }
}
