import type { ExerciseProgressResponse, ProgressPointResponse, TrackedMetrics } from '@workouterr/api-client';
import { tracksWeight } from '@workouterr/domain';
import { formatDecimal } from '../../core/utils/format';
import { sessionDate } from '../history/history-format';
import { formatSet, type ValueFormat } from '../session/services/session-format';

// How the progress page shows an exercise's chart (docs/design/screens/ProgressScreen.jsx). The values are the API's
// (project scope, Progress): this only picks the one the chart shows and writes it. Dates are the session's own, on
// the clock of the time zone it was done in.

// The toggle WEIGHT_REPS offers: the top set's weight or the volume.
export type ChartMode = 'top' | 'volume';
// What the chart shows: the mode picked for WEIGHT_REPS; WEIGHT_TIME has only its top set, REPS and TIME their best.
export type ChartView = ChartMode | 'best';

// Whether the exercise's chart offers the toggle: only WEIGHT_REPS has a volume.
export function offersVolume(metrics: TrackedMetrics) {
  return metrics === 'WEIGHT_REPS';
}

export function chartView(metrics: TrackedMetrics, mode: ChartMode): ChartView {
  if (offersVolume(metrics)) {
    return mode;
  }
  return tracksWeight(metrics) ? 'top' : 'best';
}

export interface ChartBar {
  readonly sessionId: string;
  // The value the bar's height stands for (kg, reps or seconds).
  readonly value: number;
  // Under the bar: `28 Nov`.
  readonly label: string;
  // The session's date in full, and the value as the page writes it: `70 kg × 5`, `1470 kg`, `12 reps`, `1:00`,
  // `32 kg × 45 s`.
  readonly date: string;
  readonly valueText: string;
}

// One bar per point, oldest first, as the API sends them. The format's metrics are the exercise's.
export function chartBars(progress: ExerciseProgressResponse, view: ChartView, format: ValueFormat): ChartBar[] {
  return progress.points.map((point) => {
    const showsVolume = view === 'volume';
    const volume = point.volume ?? 0;
    return {
      sessionId: point.sessionId,
      value: showsVolume ? volume : valueOf(point, format),
      label: sessionDate(point, format.language, { day: 'numeric', month: 'short' }),
      date: sessionDate(point, format.language, { dateStyle: 'medium' }),
      // Volume is as logged, so never "/side".
      valueText: showsVolume
        ? format.translate('session.values.weight', { value: formatDecimal(volume, format.language) })
        : formatSet(point, format),
    };
  });
}

// The best set's value on the chart: the top set's weight (also for weight + time), the most reps, the longest time.
function valueOf(point: ProgressPointResponse, format: ValueFormat) {
  switch (format.metrics) {
    case 'WEIGHT_REPS':
      return point.weight ?? 0;
    case 'REPS':
      return point.reps ?? 0;
    case 'TIME':
      return point.timeSeconds ?? 0;
    case 'WEIGHT_TIME':
      return point.weight ?? 0;
  }
}

// Each bar's height as a share of the tallest (0 to 100); all 0 when every value is 0. A weight is divided here, as a
// plain number, only for the drawing: no weight is computed, and every value written comes from the API's.
export function barHeights(bars: readonly ChartBar[]) {
  const max = Math.max(0, ...bars.map((bar) => bar.value));
  return bars.map((bar) => (max > 0 ? (bar.value / max) * 100 : 0));
}
