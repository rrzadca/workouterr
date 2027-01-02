import { Location } from '@angular/common';
import { httpResource } from '@angular/common/http';
import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  linkedSignal,
  signal,
  untracked,
  viewChild,
  viewChildren,
  type ElementRef,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadDialog, type RadDialogRef } from '@rrzadca/radinf-ui/dialog';
import { RadFormInputRadio, RadFormInputRadioGroup } from '@rrzadca/radinf-ui/form-inputs/form-input-radio';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import { ListActivitiesResponse, ListSessionsResponse } from '@workouterr/api-client';
import { loadState } from '../../core/api/load-state';
import { LanguageService } from '../../core/i18n/language';
import { PageDate } from '../../core/utils/page-date';
import { dayFormat, dayMs, mondayOf, weekTitle } from '../../core/utils/week';
import { PageLayout } from '../../layout/page-layout/page-layout';
import { ActivePlanService } from '../plans/active-plan';
import { entryButtonIn, WeekRow } from '../week/week-row/week-row';
import {
  openEntryDetails,
  type EntryDetailsChange,
  type EntryToShow,
} from './entry-details-dialog/entry-details-dialog';
import { entryFilters, filterEntries, historyEntries, type EntryFilter } from './history-entries';
import { drawnWeekCount, historyWeeks, weeksByMonth } from './history-weeks';

// How many weeks are drawn at first, and at least added each time the end comes near.
const weeksAtOnce = 8;

// An entry with the week it stands in.
interface PlacedEntry {
  readonly id: string;
  readonly monday: number;
}

// What was done, as weeks (project scope, Session tracking → Session history): a card with a row per week (`WeekRow`, as
// on the start page), the current one on top, by month, back to the first entry. Both lists, the finished sessions and
// the stored activities, load whole; scrolling only draws more weeks, and those drawn stay. When only one of the two
// loads, the page shows it, with a notice. Tapping an entry opens its details in a dialog, which the address names
// (`?entry=<id>`), so a reload opens it again. What is changed or deleted there is asked for again under it, with the
// weeks staying where they are. Online only.
@Component({
  host: { '(document:visibilitychange)': 'pageDate.readAgain()' },
  imports: [PageLayout, RadButton, RadFormInputRadio, RadFormInputRadioGroup, RadSpinner, TranslocoDirective, WeekRow],
  providers: [PageDate],
  selector: 'app-history',
  templateUrl: './history.html',
})
export class History {
  private readonly activePlans = inject(ActivePlanService);
  private readonly dialog = inject(RadDialog);
  private readonly languages = inject(LanguageService);
  private readonly location = inject(Location);
  protected readonly pageDate = inject(PageDate);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly filters = entryFilters;

  // The week at the top of the screen before the weeks change, to put back there after.
  private placeToKeep: { readonly monday: number; readonly offset: number } | null = null;
  // The entry the focus went back to while the lists are asked for again, whose answer may take it away.
  private focusedEntry: PlacedEntry | null = null;

  // What scrolls, and the line under its last week while there are more.
  private readonly list = viewChild<ElementRef<HTMLElement>>('list');
  private readonly end = viewChild<ElementRef<HTMLElement>>('end');

  private readonly weekRows = viewChildren(WeekRow);

  private readonly addressParams = toSignal(this.route.queryParamMap, { requireSync: true });
  // The entry the address names. Set with every change of the address, as the router only follows later.
  private readonly askedId = linkedSignal(() => this.addressParams().get('entry'));
  private readonly openDialog = signal<Pick<RadDialogRef, 'close'> | null>(null);
  // The entry to scroll to once its week is drawn: only the one the page was opened with.
  private readonly entryToReveal = signal<PlacedEntry | null>(null);
  private readonly chosenFilter = signal<EntryFilter>('all');

  private readonly sessions = httpResource(() => '/api/sessions', { parse: ListSessionsResponse.parse });
  private readonly activities = httpResource(() => '/api/activities', { parse: ListActivitiesResponse.parse });
  private readonly sessionsState = computed(() => loadState(this.sessions));
  private readonly activitiesState = computed(() => loadState(this.activities));
  // Each list once loaded, else empty; it stays while it is asked for again.
  private readonly sessionList = computed(() => (this.sessions.hasValue() ? this.sessions.value() : []));
  private readonly activityList = computed(() => (this.activities.hasValue() ? this.activities.value() : []));
  // Until both have answered or failed, so the weeks never jump.
  protected readonly loading = computed(
    () => this.sessionsState() === 'loading' || this.activitiesState() === 'loading',
  );
  // With no activities to show instead, failed sessions are the page's error.
  protected readonly failed = computed(
    () => !this.loading() && this.sessionsState() === 'failed' && this.activityList().length === 0,
  );
  // The kind missing from the weeks, which the notice names.
  protected readonly missing = computed(() => {
    if (this.sessionsState() === 'failed') {
      return 'sessions';
    }
    return this.activitiesState() === 'failed' ? 'activities' : null;
  });

  // Only a user with activities has something to filter, and only a whole history.
  protected readonly hasFilter = computed(() => this.missing() === null && this.activityList().length > 0);
  protected readonly filter = computed(() => (this.hasFilter() ? this.chosenFilter() : 'all'));
  private readonly allEntries = computed(() =>
    this.loading() ? [] : historyEntries(this.sessionList(), this.activityList()),
  );
  private readonly weeks = computed(() =>
    historyWeeks(filterEntries(this.allEntries(), this.filter()), this.pageDate.today()),
  );
  // The week the drawn ones go down to at least; null until more are wanted than at first.
  private readonly drawnDownTo = signal<number | null>(null);
  private readonly drawnWeeks = computed(() => {
    const weeks = this.weeks();
    if (weeks.length === 0) {
      return weeks;
    }
    const atFirst = weeks[0].monday - (weeksAtOnce - 1) * 7 * dayMs;
    return weeks.slice(0, drawnWeekCount(weeks, Math.min(atFirst, this.drawnDownTo() ?? atFirst)));
  });
  protected readonly hasMoreWeeks = computed(() => this.drawnWeeks().length < this.weeks().length);
  protected readonly months = computed(() => {
    const language = this.languages.language();
    const today = this.pageDate.today();
    return weeksByMonth(this.drawnWeeks(), today, language).map((month) => ({
      ...month,
      // The week's range; null on the current week, which the template calls "This week".
      weeks: month.weeks.map((week) => ({ ...week, title: weekTitle(week.monday, today, language) })),
    }));
  });
  // Any week's days have the same names, in the same order.
  protected readonly weekdays = computed(() => {
    const format = dayFormat(this.languages.language(), { weekday: 'short' });
    const monday = mondayOf(this.pageDate.today());
    return Array.from({ length: 7 }, (_, index) => format.format(monday + index * dayMs));
  });

  private readonly askedEntry = computed(() => {
    const id = this.askedId();
    return id === null ? null : (this.allEntries().find(({ record }) => record.id === id) ?? null);
  });
  // The entry the address names is in neither list: it no longer exists. (With one list failed, it may be in that one.)
  protected readonly isGone = computed(
    () => this.askedId() !== null && !this.openDialog() && !this.askedEntry() && this.missing() === null,
  );

  constructor() {
    // More weeks once the end of those drawn is within a screen of view: after scrolling, but also after turning the
    // iPad. A new observer reports at once, so weeks are added until the end is out of reach.
    afterRenderEffect((onCleanup) => {
      this.drawnWeeks();
      const list = this.list()?.nativeElement;
      const end = this.end()?.nativeElement;
      if (!list || !end) {
        return;
      }
      const observer = new IntersectionObserver(
        (changes) => {
          if (changes.some((change) => change.isIntersecting)) {
            this.drawMore();
          }
        },
        { root: list, rootMargin: '0px 0px 100% 0px' },
      );
      observer.observe(end);
      onCleanup(() => observer.disconnect());
    });

    // Safari doesn't hold the scroll when something above changes (a filter, a session that moved, a new week), so the page
    // does. A component's effect runs before its template is updated, so this one still finds the weeks as they were.
    effect(() => {
      this.weeks();
      untracked(() => this.notePlace());
    });
    afterRenderEffect(() => {
      this.weeks();
      untracked(() => this.returnToPlace());
    });

    // The entry the address names opens once it has loaded. One that was tapped is open already.
    afterRenderEffect(() => {
      const entry = this.askedEntry();
      untracked(() => {
        if (entry && !this.openDialog()) {
          const { kind, record } = entry;
          const placed = { id: record.id, monday: mondayOf(entry.day) };
          this.openDetails(
            {
              kind,
              id: record.id,
              title: kind === 'session' ? record.routineName : record.name,
              hasRecording: kind === 'activity' && record.hasRecording === true,
            },
            placed,
          );
          this.drawDownTo(placed.monday);
          this.entryToReveal.set(placed);
        }
      });
    });
    afterRenderEffect(() => {
      const entry = this.entryToReveal();
      // The weeks in the page, not those about to be: it may have to wait for the render that draws its week.
      this.weekRows();
      const button = entry && this.entryButton(entry);
      if (button) {
        button.scrollIntoView({ block: 'center' });
        this.entryToReveal.set(null);
      }
    });

    // An entry that left its week took the focus with it: the browser then leaves it on <body>.
    afterRenderEffect(() => {
      this.weeks();
      const isLoading = this.sessions.isLoading() || this.activities.isLoading();
      if (this.focusedEntry && document.activeElement === document.body) {
        this.focus(this.focusedEntry);
      }
      if (!isLoading) {
        this.focusedEntry = null;
      }
    });

    // The dialogs close by themselves only on Back, not when the login ends.
    inject(DestroyRef).onDestroy(() => {
      const dialog = this.openDialog();
      this.openDialog.set(null);
      dialog?.close();
    });
  }

  protected showOnly(filter: EntryFilter | null) {
    if (filter) {
      this.chosenFilter.set(filter);
    }
  }

  protected retry() {
    for (const list of [this.sessions, this.activities]) {
      if (list.error()) {
        list.reload();
      }
    }
  }

  protected tapEntry(entry: EntryToShow, monday: number) {
    this.openDetails(entry, { id: entry.id, monday });
    this.nameInAddress(entry.id);
  }

  private openDetails({ kind, id, title, hasRecording }: EntryToShow, placed: PlacedEntry) {
    let isListStale = false;
    const dialogRef = openEntryDetails(this.dialog, {
      entry: { kind, id, title, hasRecording },
      onChange: (change) => {
        if (change === 'notFound') {
          isListStale = true;
        } else {
          if (kind === 'activity') {
            this.reloadWithoutActivity(id);
          } else {
            this.reloadAfterSessionChange(id, change);
          }
        }
      },
    });
    this.openDialog.set(dialogRef);
    dialogRef.closed.subscribe(() => {
      // Closed because the page went.
      if (this.openDialog() !== dialogRef) {
        return;
      }
      this.openDialog.set(null);
      // Back closes the dialog before the router follows: naming the address again would cancel that step.
      if (this.location.path() !== this.router.url) {
        this.askedId.set(null);
        return;
      }
      this.nameInAddress(null);
      if (isListStale) {
        this.sessions.reload();
        this.activities.reload();
      }
      // Set here, not left to the dialog: Safari doesn't focus a tapped button, so the dialog can't know where to return.
      this.focus(placed);
      this.focusedEntry = this.sessions.isLoading() || this.activities.isLoading() ? placed : null;
    });
  }

  // The sessions follow the change, and so does the plan's rotation, which is worked out from them (its failing doesn't
  // matter here: the start page asks for the plan again).
  private reloadAfterSessionChange(id: string, change: Exclude<EntryDetailsChange, 'notFound'>) {
    if (change === 'deleted' && this.sessions.hasValue()) {
      this.sessions.set(this.sessions.value().filter((session) => session.id !== id));
    }
    this.sessions.reload();
    this.activePlans.reload();
  }

  // Only the activities follow: a session, and so the rotation, never depends on one.
  private reloadWithoutActivity(id: string) {
    if (this.activities.hasValue()) {
      this.activities.set(this.activities.value().filter((activity) => activity.id !== id));
    }
    this.activities.reload();
  }

  // In place of the address before, so Back still leaves the page in one step.
  private nameInAddress(id: string | null) {
    this.askedId.set(id);
    void this.router.navigate([], { relativeTo: this.route, queryParams: { entry: id }, replaceUrl: true });
  }

  private drawMore() {
    const last = this.drawnWeeks().at(-1);
    if (last) {
      this.drawDownTo(last.monday - weeksAtOnce * 7 * dayMs);
    }
  }

  // Weeks once drawn stay drawn.
  private drawDownTo(monday: number) {
    this.drawnDownTo.update((drawnDownTo) => Math.min(monday, drawnDownTo ?? monday));
  }

  // The focus on the entry, else (it left the week it was tapped in) on that week's heading, else (the week is gone too) on
  // the list. Without scrolling: each is where it was tapped.
  private focus({ id, monday }: PlacedEntry) {
    const target =
      this.entryButton({ id, monday }) ??
      this.weekElement(monday)?.querySelector<HTMLElement>('h3') ??
      this.list()?.nativeElement;
    target?.focus({ preventScroll: true });
  }

  private entryButton({ id, monday }: PlacedEntry) {
    const week = this.weekElement(monday);
    return week && entryButtonIn(week, id);
  }

  private weekElement(monday: number) {
    return this.list()?.nativeElement.querySelector<HTMLElement>(`[data-week="${monday}"]`) ?? null;
  }

  private notePlace() {
    const list = this.list()?.nativeElement;
    if (!list) {
      return;
    }
    const top = topUnderHeadings(list);
    for (const week of list.querySelectorAll<HTMLElement>('[data-week]')) {
      const box = week.getBoundingClientRect();
      if (box.bottom > top + 1) {
        const monday = Number(week.dataset['week']);
        this.placeToKeep = { monday, offset: box.top - top };
        // Another filter reaches as far down.
        this.drawDownTo(monday);
        return;
      }
    }
  }

  private returnToPlace() {
    const place = this.placeToKeep;
    const list = this.list()?.nativeElement;
    this.placeToKeep = null;
    if (!place || !list) {
      return;
    }
    const week = this.weekElement(place.monday);
    if (!week) {
      // The weeks now end before it, or start after it.
      const last = this.weeks().at(-1);
      list.scrollTop = last && place.monday < last.monday ? list.scrollHeight : 0;
      return;
    }
    const box = week.getBoundingClientRect();
    // A week now lower than what was scrolled past of it is shown from its top.
    const offset = box.height + place.offset > 1 ? place.offset : 0;
    const movedBy = box.top - topUnderHeadings(list) - offset;
    // Not touched without need: it would stop a scroll that is still going.
    if (Math.abs(movedBy) >= 1) {
      list.scrollTop += movedBy;
    }
  }
}

// Where the weeks come out from under the weekdays and the month's name, which stay at the top: as far down as the list
// keeps free for them when it scrolls something into view (its `scroll-padding-top`).
function topUnderHeadings(list: HTMLElement) {
  return list.getBoundingClientRect().top + (Number.parseFloat(getComputedStyle(list).scrollPaddingTop) || 0);
}
