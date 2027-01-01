import { httpResource, HttpStatusCode } from '@angular/common/http';
import { Component, computed, inject, input, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import { GetActivityRecordingResponse } from '@workouterr/api-client';
import { isStatus } from '../../../core/api/request-error';
import { LanguageService } from '../../../core/i18n/language';
import { reloadPage } from '../../../layout/new-version-dialog/reload-page';
import { formatMomentTime } from '../../charts/recording-line';
import { RecordingLineChart } from '../../charts/recording-line-chart/recording-line-chart';
import { ActivityMap } from '../activity-map/activity-map';
import { recordedTrack } from '../activity-track';
import { noReading, type RecordedValue, recordedValues } from '../recording-values';

// What the device recorded during an activity: its track on a map, and a chart per value over the same time, with one marked
// moment in them all (project scope, Strava → Activities in the history). It asks for the recording itself, so what is around it never waits,
// and fails and tries again alone. Until the recording is there it keeps the place of one chart, as it can't know how many
// come. It is not on the page at all once the recording turns out to be gone, or to have nothing to draw. Show it only for
// an activity that has a recording.
@Component({
  host: { '[class]': "isShown() ? 'block' : 'hidden'" },
  imports: [ActivityMap, RadButton, RadSpinner, RecordingLineChart, TranslocoDirective],
  selector: 'app-activity-recording',
  templateUrl: './activity-recording.html',
})
export class ActivityRecording {
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);
  protected readonly reloadPage = inject(reloadPage);

  // As high as one chart: its title's line (24 px), the space under it (8 px) and its drawing (144 px).
  protected readonly onePlace = 'h-44 pt-8';

  readonly activityId = input.required<string>();
  // Strava's sport type, which decides the units; null for a sport without one.
  readonly sportType = input.required<string | null>();

  // The moment a finger or the mouse is at, on any of the charts.
  protected readonly markedSeconds = signal<number | null>(null);

  private readonly recording = httpResource(() => `/api/activities/${this.activityId()}/recording`, {
    parse: GetActivityRecordingResponse.parse,
  });
  // (A resource's value can't be read while it is in error: `hasValue` first.)
  private readonly values = computed(() =>
    this.recording.hasValue()
      ? recordedValues(this.recording.value(), this.sportType(), {
          language: this.languages.language(),
          translate: (key, params) => this.transloco.translate(key, params),
        })
      : null,
  );
  // Null while it loads too, as only the recording tells whether there is a map.
  protected readonly track = computed(() =>
    this.recording.hasValue() ? recordedTrack(this.recording.value(), this.sportType()) : null,
  );
  protected readonly markedPosition = computed(() => {
    const marked = this.markedSeconds();
    return marked === null ? null : (this.track()?.positionAt(marked) ?? null);
  });
  // The resource keeps its error while it is asked again.
  protected readonly failed = computed(() => !this.recording.isLoading() && !!this.recording.error());
  protected readonly isShown = computed(() => {
    const isGone = isStatus(this.recording.error(), HttpStatusCode.NotFound);
    return !isGone && (this.hasCharts() || !!this.track());
  });
  // Also until the recording is there, when the place of one is kept.
  protected readonly hasCharts = computed(() => this.values()?.length !== 0);
  // Empty until the recording is there.
  protected readonly charts = computed(() => {
    const marked = this.markedSeconds();
    return (this.values() ?? []).map((value) => ({
      ...value,
      reading: marked === null ? null : readingAt(value, marked),
    }));
  });
  protected readonly sideLabels = computed(() => (this.values() ?? []).flatMap(({ axisLabels }) => axisLabels));

  protected retry() {
    this.recording.reload();
  }
}

// The marked moment in a chart's header (`1:02:15 · 142 bpm`). It was marked on one chart, and another can lack its value.
function readingAt({ line, formatReading }: RecordedValue, marked: number) {
  const moment = line.moments.find(({ seconds }) => seconds === marked);
  return `${formatMomentTime(marked)} · ${moment ? formatReading(moment.value) : noReading}`;
}
