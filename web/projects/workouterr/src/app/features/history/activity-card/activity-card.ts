import { httpResource, HttpStatusCode } from '@angular/common/http';
import { Component, computed, input } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadBadge } from '@rrzadca/radinf-ui/badge';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import { GetActivityResponse } from '@workouterr/api-client';
import { isStatus } from '../../../core/api/request-error';
import { ActivityDetails } from '../activity-details/activity-details';

// A stored activity in the history, where a session's card is (project scope, Strava → Activities in the history): read
// only, as its source is where it is corrected. It loads the activity itself: another ID cancels the request for the
// one before and drops its answer.
@Component({
  imports: [ActivityDetails, RadBadge, RadButton, RadSpinner, TranslocoDirective],
  selector: 'app-activity-card',
  templateUrl: './activity-card.html',
})
export class ActivityCard {
  readonly activityId = input.required<string>();

  protected readonly request = httpResource(() => `/api/activities/${this.activityId()}`, {
    parse: GetActivityResponse.parse,
  });
  // A Garmin sync or a new import removed it while the page was open.
  protected readonly isGone = computed(() => isStatus(this.request.error(), HttpStatusCode.NotFound));
  // (A resource's value can't be read while it is in error: `hasValue` first.)
  protected readonly loadedActivity = computed(() => (this.request.hasValue() ? this.request.value() : null));
}
