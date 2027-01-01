import { Component, input } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

// "View on Strava": opens one activity on Strava in a new tab, and says so to a screen reader. Its place decides whether
// there is an activity to open, and how large the text is.
@Component({
  host: { class: 'flex shrink-0' },
  imports: [TranslocoDirective],
  selector: 'app-strava-activity-link',
  templateUrl: './strava-activity-link.html',
})
export class StravaActivityLink {
  // Strava's own ID of the activity.
  readonly activityId = input.required<number>();
}
