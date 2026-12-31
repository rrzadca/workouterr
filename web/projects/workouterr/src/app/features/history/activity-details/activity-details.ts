import { Component, computed, inject, input } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import type { ActivityDetailsResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { activityValues } from '../../activities/activity-format';
import { sportOf } from '../../activities/sports';

// A stored activity's start, sport, values and source, read only. It loads nothing. The history's card and the details
// dialog show it under a title of their own.
@Component({
  host: { class: 'block' },
  imports: [RadIcon, TranslocoDirective],
  selector: 'app-activity-details',
  templateUrl: './activity-details.html',
})
export class ActivityDetails {
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);

  readonly activity = input.required<ActivityDetailsResponse>();

  protected readonly view = computed(() => {
    const activity = this.activity();
    const language = this.languages.language();
    const format = {
      language,
      translate: (key: string, params: Record<string, unknown>) => this.transloco.translate(key, params),
    };
    // The start is on the activity's own clock, with no zone to show: read and written in UTC, it stays as it is.
    const start = Date.parse(`${activity.localDate}T${activity.localStartTime.slice(0, 8)}Z`);
    const write = (style: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat(language, { ...style, timeZone: 'UTC' }).format(start);
    return {
      startedAt: `${write({ dateStyle: 'full' })} · ${write({ timeStyle: 'short' })}`,
      sport: sportOf(activity, format.translate),
      values: activityValues(activity, format),
      source: activity.source,
    };
  });
}
