import { httpResource } from '@angular/common/http';
import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  type ChartPeriod,
  GetVolumeChartResponse,
  type VolumeChartResponse,
  type VolumePointResponse,
} from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { formatDecimal } from '../../../core/utils/format';
import { pluralKey } from '../../../core/utils/plural';
import { formatIsoDate, isoDate } from '../../../core/utils/week';
import { ChartCard, type PointTexts } from '../../charts/chart-card/chart-card';
import { changeScale } from '../../charts/chart-format';
import { usualFirstPeriod } from '../../charts/chart-periods';
import { lineLooks } from '../../charts/line-looks';

const looks = Object.values(lineLooks);
const lineWidth = 2;

// The volume of every exercise shown in progress (project scope, Progress), a line each, on the shared `ChartCard`,
// from `GET /api/progress/volumes`. The lines are by name, and each takes its look from its place in that list, so
// adding or renaming an exercise can move the others' colours.
@Component({
  imports: [ChartCard, RouterLink, TranslocoDirective],
  selector: 'app-volume-card',
  templateUrl: './volume-card.html',
})
export class VolumeCard {
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);

  protected readonly scale = changeScale;

  // The day's heaviest weight and its sets: what was lifted, where the line shows the change in volume. A dash from an API
  // that doesn't have them yet.
  protected readonly describePoint = (_exerciseId: string, point: VolumePointResponse): PointTexts => {
    const language = this.languages.language();
    const { date, topWeight, topWeightSets } = point;
    return {
      value:
        topWeight == null || topWeightSets == null
          ? '–'
          : this.transloco.translate(pluralKey('progress.volume.weightSets', topWeightSets, language), {
              weight: this.transloco.translate<string>('session.values.weight', {
                value: formatDecimal(topWeight, language),
              }),
              count: topWeightSets,
            }),
      date: formatIsoDate(date, this.today(), language),
    };
  };

  // As `localDay` gives it.
  readonly today = input.required<number>();

  protected readonly period = signal<ChartPeriod>(usualFirstPeriod);
  protected readonly volumes = httpResource(
    () => ({ url: '/api/progress/volumes', params: { today: isoDate(this.today()), period: this.period() } }),
    { parse: GetVolumeChartResponse.parse },
  );
  // The lines last answered: a resource forgets its value when its request changes, and the old ones stay until the new
  // ones come.
  private readonly lastAnswer = linkedSignal<VolumeChartResponse | null, VolumeChartResponse | null>({
    source: () => (this.volumes.hasValue() ? this.volumes.value() : null),
    computation: (answer, previous) => answer ?? previous?.value ?? null,
  });

  // Until the first answer there may be some, so the card keeps its place for them.
  protected readonly hasLines = computed(() => this.lastAnswer()?.lines.length !== 0);
  protected readonly lines = computed(() => {
    const language = this.languages.language();
    return [...(this.lastAnswer()?.lines ?? [])]
      .sort(
        (first, second) =>
          first.name.localeCompare(second.name, language) || first.exerciseId.localeCompare(second.exerciseId),
      )
      .map(({ exerciseId, name, isArchived }, index) => ({
        id: exerciseId,
        label: isArchived ? this.transloco.translate('progress.archived', { name }) : name,
        width: lineWidth,
        // The API keeps to as many lines as there are looks; two saves at once can end one over.
        ...looks[index % looks.length],
      }));
  });
  protected readonly chart = computed(() => {
    const answer = this.lastAnswer();
    return answer && Object.fromEntries(answer.lines.map(({ exerciseId, points }) => [exerciseId, points]));
  });
}
