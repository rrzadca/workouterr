import { httpResource } from '@angular/common/http';
import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { GetVolumeChartResponse, type VolumePointResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { formatDecimal } from '../../../core/utils/format';
import { pluralKey } from '../../../core/utils/plural';
import { formatIsoDate, isoDate } from '../../../core/utils/week';
import { ChartCard, type PointTexts } from '../../charts/chart-card/chart-card';
import { changeScale } from '../../charts/chart-format';
import { lineLooks } from '../../charts/line-looks';
import { ChartChoice, lastAnswerOf } from '../chart-choice';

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
  // Those to pick from.
  readonly years = input<readonly number[]>([]);

  protected readonly choice = new ChartChoice('THREE_MONTHS');
  protected readonly volumes = httpResource(
    () => ({ url: '/api/progress/volumes', params: { today: isoDate(this.today()), ...this.choice.params() } }),
    { parse: GetVolumeChartResponse.parse },
  );
  private readonly lastAnswer = lastAnswerOf(this.volumes, this.choice);
  // The year on screen, also while another loads; null for a period.
  protected readonly shownYear = computed(() => this.lastAnswer()?.year ?? null);

  // Until the first answer there may be some, so the card keeps its place for them.
  protected readonly hasLines = computed(() => this.lastAnswer()?.answer.lines.length !== 0);
  protected readonly lines = computed(() => {
    const language = this.languages.language();
    return [...(this.lastAnswer()?.answer.lines ?? [])]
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
    const lines = this.lastAnswer()?.answer.lines;
    return lines ? Object.fromEntries(lines.map(({ exerciseId, points }) => [exerciseId, points])) : null;
  });
}
