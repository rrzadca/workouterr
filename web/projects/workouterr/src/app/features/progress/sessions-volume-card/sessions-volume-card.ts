import { httpResource } from '@angular/common/http';
import { Component, computed, inject, input } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { GetSessionsVolumeChartResponse, type SessionsVolumePointResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { formatIsoDate, isoDate } from '../../../core/utils/week';
import { ChartCard, type PointTexts } from '../../charts/chart-card/chart-card';
import { formatWeightLifted, weightLiftedScale } from '../../charts/chart-format';
import { ChartChoice, lastAnswerOf } from '../chart-choice';
import { namedLines } from '../named-lines';

// The weight lifted in each session of a training plan (project scope, Progress), a line for each plan with one in the days
// shown, on the shared `ChartCard`, from `GET /api/progress/session-volumes`. The plan's routines are all on its line, so
// each point names its own. The card isn't there for a user whose plan sessions never lifted anything: it leaves no gap, as
// its host has no box.
@Component({
  host: { class: 'contents' },
  imports: [ChartCard, TranslocoDirective],
  selector: 'app-sessions-volume-card',
  templateUrl: './sessions-volume-card.html',
})
export class SessionsVolumeCard {
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);

  protected readonly scale = weightLiftedScale;

  protected readonly describePoint = (
    _planId: string,
    { date, weightLifted, routineNames }: SessionsVolumePointResponse,
  ): PointTexts => {
    const language = this.languages.language();
    return {
      value: formatWeightLifted(weightLifted, language),
      // More than one only for two sessions of the plan on one day.
      detail: routineNames.join(', '),
      date: formatIsoDate(date, this.today(), language),
    };
  };

  // As `localDay` gives it.
  readonly today = input.required<number>();
  // Those to pick from.
  readonly years = input<readonly number[]>([]);

  protected readonly choice = new ChartChoice('THREE_MONTHS');
  protected readonly volumes = httpResource(
    () => ({
      url: '/api/progress/session-volumes',
      params: { today: isoDate(this.today()), ...this.choice.params() },
    }),
    { parse: GetSessionsVolumeChartResponse.parse },
  );
  private readonly lastAnswer = lastAnswerOf(this.volumes, this.choice);
  // The year on screen, also while another loads; null for a period.
  protected readonly shownYear = computed(() => this.lastAnswer()?.year ?? null);

  // Ever, not only in the days shown. Until the first answer there may be some, so the card keeps its place for them.
  protected readonly hasSessions = computed(() => this.lastAnswer()?.answer.hasSessions ?? true);
  protected readonly lines = computed(() => {
    const language = this.languages.language();
    return namedLines(
      (this.lastAnswer()?.answer.lines ?? []).map(({ planId, ...line }) => ({ id: planId, ...line })),
      language,
      (name) => this.transloco.translate('progress.archived', { name }),
    );
  });
  protected readonly chart = computed(() => {
    const lines = this.lastAnswer()?.answer.lines;
    return lines ? Object.fromEntries(lines.map(({ planId, points }) => [planId, points])) : null;
  });
}
