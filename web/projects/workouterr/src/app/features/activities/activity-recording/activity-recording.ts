import { httpResource, HttpStatusCode } from '@angular/common/http';
import { Component, computed, inject, input, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import { GetActivityRecordingResponse } from '@workouterr/api-client';
import { isStatus } from '../../../core/api/request-error';
import { LanguageService } from '../../../core/i18n/language';
import { formatDecimal } from '../../../core/utils/format';
import { reloadPage } from '../../../layout/new-version-dialog/reload-page';
import { lineColours } from '../../charts/line-looks';
import { extremesOf, formatMomentTime, heartRateAxis, recordingLine } from '../../charts/recording-line';
import { RecordingLineChart } from '../../charts/recording-line-chart/recording-line-chart';
import { formatDurationSeconds } from '../../history/history-format';
import { formatHeartRate } from '../activity-format';

// What the device recorded during an activity, drawn over its time: the heart rate (project scope, Strava → Activities in
// the history). It asks for the recording itself, so what is around it never waits, and fails and tries again alone. Its
// place is as high in every state, so nothing moves when the drawing comes. It is not on the page at all once the
// recording turns out to be gone, or to have no heart rate. Show it only for an activity that has a recording.
@Component({
  host: { '[class]': "isShown() ? 'block' : 'hidden'" },
  imports: [RadButton, RadSpinner, RecordingLineChart, TranslocoDirective],
  selector: 'app-activity-recording',
  templateUrl: './activity-recording.html',
})
export class ActivityRecording {
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);
  protected readonly reloadPage = inject(reloadPage);

  protected readonly colourToken = lineColours.red.token;

  readonly activityId = input.required<string>();

  // The moment a finger or the mouse is at, which the drawing finds.
  protected readonly markedSeconds = signal<number | null>(null);

  private readonly recording = httpResource(() => `/api/activities/${this.activityId()}/recording`, {
    parse: GetActivityRecordingResponse.parse,
  });
  // (A resource's value can't be read while it is in error: `hasValue` first.)
  private readonly line = computed(() =>
    this.recording.hasValue() ? recordingLine(this.recording.value().stretches, ({ heartRate }) => heartRate) : null,
  );
  // The resource keeps its error while it is asked again.
  protected readonly failed = computed(() => !this.recording.isLoading() && !!this.recording.error());
  protected readonly isShown = computed(() => {
    const isGone = isStatus(this.recording.error(), HttpStatusCode.NotFound);
    return !isGone && this.line()?.moments.length !== 0;
  });

  private readonly format = computed(() => ({
    language: this.languages.language(),
    translate: (key: string, params: Record<string, unknown>) => this.transloco.translate(key, params),
  }));
  protected readonly formatValue = computed(() => {
    const format = this.format();
    return (heartRate: number) => formatHeartRate(heartRate, format);
  });
  // What is drawn, and the sentence in its place for screen readers; null until there is a heart rate to draw.
  protected readonly chart = computed(() => {
    const line = this.line();
    if (!line || line.moments.length === 0) {
      return null;
    }
    const format = this.format();
    const { lowest, highest } = extremesOf(line.moments);
    return {
      line,
      valueAxis: heartRateAxis([lowest.value, highest.value]),
      sentence: format.translate('activities.recording.heartRateSentence', {
        lowest: formatDecimal(lowest.value, format.language),
        highest: formatHeartRate(highest.value, format),
        duration: formatDurationSeconds(line.lastSeconds, format),
        lowestAt: formatMomentTime(lowest.seconds),
        highestAt: formatMomentTime(highest.seconds),
      }),
    };
  });
  // The marked moment in the header (`1:02:15 · 142 bpm`).
  protected readonly reading = computed(() => {
    const marked = this.line()?.moments.find(({ seconds }) => seconds === this.markedSeconds());
    return marked ? `${formatMomentTime(marked.seconds)} · ${this.formatValue()(marked.value)}` : null;
  });

  protected retry() {
    this.recording.reload();
  }
}
