import { afterRenderEffect, Component, computed, type ElementRef, inject, output, viewChild } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { LanguageService } from '../../../core/i18n/language';
import { weekTitle } from '../../../core/utils/week';
import type { EntryToShow } from '../../history/entry-details-dialog/entry-details-dialog';
import { formatDuration, type ExerciseViewFormat } from '../../history/history-format';
import { formatDistance, formatMovingTime } from '../../activities/activity-format';
import { sportOf } from '../../activities/sports';
import { weekDays, type DayMark, type WeekEntry } from './week';
import { WeekNavigation } from './week-navigation';

// The start page's card with a week, Monday to Sunday: a tick on each day a session was finished, a quieter one on each
// with only activities, today outlined, and what was done, sessions and stored activities together: an icon, a name and
// a duration or distance, under the day or, where the days are too narrow for text (a phone), in a list under the week.
// Tapping one tells the page, which opens its details. Previous / next move between weeks (never past the current one), and "This week"
// returns to it; the week and what was done in it come from `WeekNavigation`, which `Home` provides.
@Component({
  imports: [RadButton, RadIcon, TranslocoDirective],
  selector: 'app-week-card',
  templateUrl: './week-card.html',
})
export class WeekCard {
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);
  protected readonly navigation = inject(WeekNavigation);

  readonly entryTapped = output<EntryToShow>();

  private readonly card = viewChild.required<ElementRef<HTMLElement>>('card');
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  // The entry given the focus while the week is asked for again, whose answer may move it or take it away.
  private focusedEntryId: string | null = null;

  // The day's circle, by its mark.
  protected readonly markColours = {
    session: 'bg-accent text-text-on-accent',
    activity: 'bg-accent-soft text-accent-hover',
    none: 'bg-surface-sunken text-text-muted',
  } as const satisfies Record<NonNullable<DayMark> | 'none', string>;

  // The week's range ("Nov 30 – Dec 6"); null on the current week, which the template calls "This week".
  protected readonly title = computed(() =>
    weekTitle(this.navigation.monday(), this.navigation.today(), this.languages.language()),
  );
  protected readonly days = computed(() => {
    const language = this.languages.language();
    const format = {
      language,
      translate: (key: string, params: Record<string, unknown>) => this.transloco.translate(key, params),
    };
    const done = { sessions: this.navigation.sessions(), activities: this.navigation.activities() };
    return weekDays(this.navigation.monday(), done, this.navigation.today(), language).map((day) => ({
      ...day,
      entries: day.entries.map((entry) => ({
        kind: entry.kind,
        id: entry.record.id,
        ...entryView(entry, format),
      })),
    }));
  });
  protected readonly daysWithEntries = computed(() => this.days().filter((day) => day.entries.length > 0));

  constructor() {
    // An entry that left its place took the focus with it: the browser then leaves it on <body>.
    afterRenderEffect(() => {
      this.days();
      const isLoading = this.navigation.loading();
      if (this.focusedEntryId && document.activeElement === document.body) {
        this.focusEntry(this.focusedEntryId);
      }
      if (!isLoading) {
        this.focusedEntryId = null;
      }
    });
  }

  // Where the focus goes once an entry's details close: the entry, else (not in the week shown) the title. An entry is in
  // the page twice, under its day and in the list, and only one of them is on screen: the other has no `offsetParent`.
  focusEntry(id: string) {
    const entry = [...this.card().nativeElement.querySelectorAll<HTMLElement>(`[data-entry="${id}"]`)].find(
      (button) => button.offsetParent !== null,
    );
    if (!entry) {
      this.focusTitle();
      return;
    }
    entry.focus();
    this.focusedEntryId = this.navigation.loading() ? id : null;
  }

  focusTitle() {
    this.focusedEntryId = null;
    this.heading().nativeElement.focus();
  }
}

// What the card shows of an entry: its icon, named for screen readers as nothing else tells the sport (or a session from
// weight training, which has the dumbbell too), its name, and one detail (null when an activity has none).
function entryView({ kind, record }: WeekEntry, format: ExerciseViewFormat) {
  if (kind === 'session') {
    return {
      icon: 'dumbbell' as const,
      iconLabel: format.translate('home.week.session', {}),
      title: record.routineName,
      detail: formatDuration(record, format),
    };
  }
  const sport = sportOf(record, format.translate);
  return {
    icon: sport.icon,
    iconLabel: sport.name,
    title: record.name,
    // A sport without a distance (yoga, a gym workout from the watch) shows how long it took instead.
    detail: formatDistance(record.distanceMeters, format) ?? formatMovingTime(record.movingTimeSeconds, format),
  };
}
