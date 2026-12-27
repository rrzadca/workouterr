import { httpResource } from '@angular/common/http';
import { computed, linkedSignal, type Signal, signal } from '@angular/core';
import { type BodyChartPeriod, type BodyChartResponse, GetBodyChartResponse } from '@workouterr/api-client';
import { isoDate } from '../../core/utils/week';

// What one card of the Measures page draws: its period and its own request to `GET /api/body/chart`, so it loads, fails and
// tries again without the other. The answer has the weight and the measures both, and each card takes its own. Called in
// a field initializer, as `httpResource` needs an injection context. `today`: as `localDay` gives it.
export function bodyChart(today: Signal<number>) {
  // Entries are made every few days, so the last months say the most.
  const period = signal<BodyChartPeriod>('THREE_MONTHS');
  const answer = httpResource(
    () => ({ url: '/api/body/chart', params: { today: isoDate(today()), period: period() } }),
    { parse: GetBodyChartResponse.parse },
  );
  return {
    period,
    // The points last answered: a resource forgets its value when its request changes, and the old lines stay until the
    // new ones come.
    lastAnswer: linkedSignal<BodyChartResponse | null, BodyChartResponse | null>({
      source: () => (answer.hasValue() ? answer.value() : null),
      computation: (points, previous) => points ?? previous?.value ?? null,
    }).asReadonly(),
    failed: computed(() => !!answer.error()),
    loading: answer.isLoading,
    reload: () => {
      answer.reload();
    },
  };
}
