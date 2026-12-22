import { httpResource, HttpStatusCode } from '@angular/common/http';
import { Component, computed, inject, input } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadBadge } from '@rrzadca/radinf-ui/badge';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import { GetActivityResponse } from '@workouterr/api-client';
import { isStatus } from '../../../core/api/request-error';
import { LanguageService } from '../../../core/i18n/language';
import { activityValues } from '../../activities/activity-format';
import { sportOf } from '../../activities/sports';

// A stored activity in the history, where a session's card is (project scope, Strava → Activities in the history): read
// only, as its source is where it is corrected. It loads the activity itself: another ID cancels the request for the
// one before and drops its answer.
@Component({
  imports: [RadBadge, RadButton, RadIcon, RadSpinner, TranslocoDirective],
  selector: 'app-activity-card',
  templateUrl: './activity-card.html',
})
export class ActivityCard {
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);

  readonly activityId = input.required<string>();

  protected readonly activity = httpResource(() => `/api/activities/${this.activityId()}`, {
    parse: GetActivityResponse.parse,
  });
  // A Garmin sync or a new import removed it while the page was open.
  protected readonly isGone = computed(() => isStatus(this.activity.error(), HttpStatusCode.NotFound));
  protected readonly view = computed(() => {
    if (!this.activity.hasValue()) {
      return null;
    }
    const activity = this.activity.value();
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
      name: activity.name,
      startedAt: `${write({ dateStyle: 'full' })} · ${write({ timeStyle: 'short' })}`,
      sport: sportOf(activity, format.translate),
      commute: activity.commute,
      values: activityValues(activity, format),
      source: activity.source,
    };
  });
}
