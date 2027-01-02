import { Component, computed, inject, input, output } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { LanguageService } from '../../../core/i18n/language';
import { formatDistance, formatMovingTime } from '../../activities/activity-format';
import { sportOf } from '../../activities/sports';
import type { EntryToShow } from '../../history/entry-details-dialog/entry-details-dialog';
import { formatDuration, type ExerciseViewFormat } from '../../history/history-format';
import { weekDays, type DayMark, type WeekDone, type WeekEntry } from '../week';

// A week, Monday to Sunday, as the start page's card and each row of the history show it: a tick on each day a session was
// finished, one in another colour on each with only activities, today outlined, and what was done, sessions and stored
// activities together: an icon, a name and a duration or distance, under the day or, where the days are too narrow for
// text (a phone), in a list under the week. Tapping one tells the page, which opens its details. It is as wide as its
// place, and measures itself to choose between the two. It loads nothing.
@Component({
  host: { class: '@container block' },
  imports: [RadIcon, TranslocoDirective],
  selector: 'app-week-row',
  templateUrl: './week-row.html',
})
export class WeekRow {
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);

  // The day's circle, by its mark.
  protected readonly markColours = {
    session: 'bg-highlight text-text-on-amber',
    activity: 'bg-accent text-text-on-accent',
    none: 'bg-surface-sunken text-text-muted',
  } as const satisfies Record<NonNullable<DayMark> | 'none', string>;

  readonly monday = input.required<number>();
  readonly done = input.required<WeekDone>();
  readonly today = input.required<number>();
  // The weekdays' names over the days. The history has them once, over all its weeks.
  readonly showsWeekdays = input(true);

  readonly entryTapped = output<EntryToShow>();

  protected readonly days = computed(() => {
    const language = this.languages.language();
    const format = {
      language,
      translate: (key: string, params: Record<string, unknown>) => this.transloco.translate(key, params),
    };
    return weekDays(this.monday(), this.done(), this.today(), language).map((day) => ({
      ...day,
      entries: day.entries.map((entry) => ({
        kind: entry.kind,
        id: entry.record.id,
        hasRecording: entry.kind === 'activity' && entry.record.hasRecording === true,
        ...entryView(entry, format),
      })),
    }));
  });
  protected readonly daysWithEntries = computed(() => this.days().filter((day) => day.entries.length > 0));
}

// The entry's button on screen. An entry is in its row twice, under its day and in the list, and only one of them is on
// screen: the other has no `offsetParent`.
export function entryButtonIn(container: HTMLElement, entryId: string) {
  return (
    [...container.querySelectorAll<HTMLElement>(`[data-entry="${entryId}"]`)].find(
      (button) => button.offsetParent !== null,
    ) ?? null
  );
}

// What the row shows of an entry: its icon, named for screen readers as nothing else tells the sport (or a session from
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
