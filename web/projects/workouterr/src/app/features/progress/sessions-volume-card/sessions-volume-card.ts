import { httpResource } from '@angular/common/http';
import { Component, computed, inject, input, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  GetSessionsVolumeChartResponse,
  type SessionsVolumePointResponse,
  type SessionsVolumeTrendEndResponse,
  type SessionsVolumeTrendResponse,
} from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { formatIsoDate, isoDate } from '../../../core/utils/week';
import { ChartCard, type ChartFilter, type PointTexts } from '../../charts/chart-card/chart-card';
import { formatWeightLifted, weightLiftedScale } from '../../charts/chart-format';
import type { ChartLine, ChartTrend } from '../../charts/chart-line';
import { trendLook } from '../../charts/line-looks';
import { ChartChoice, lastAnswerOf } from '../chart-choice';
import { type NamedLine, namedLines } from '../named-lines';

// The weight lifted in each session of a training plan (project scope, Progress), a line for each plan with one in the days
// shown, on the shared `ChartCard`, from `GET /api/progress/session-volumes`. The plan's routines are all on its line, so
// each point names its own. The card's select shows one plan alone, without a request, as the answer has them all. The card isn't there for a user whose plan sessions never lifted anything: it leaves no gap, as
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
  // Every plan with a point in the days shown, in no order.
  private readonly plans = computed((): readonly NamedLine[] =>
    (this.lastAnswer()?.answer.lines ?? []).map(({ planId, name, isArchived }) => ({ id: planId, name, isArchived })),
  );
  // The training plan shown alone; null for all. Kept with its name, as an answer without the plan doesn't have it.
  private readonly pickedPlan = signal<NamedLine | null>(null);

  protected readonly filter = computed((): ChartFilter => {
    const plans = this.plans();
    const picked = this.pickedPlan();
    const isMissing = picked !== null && plans.every(({ id }) => id !== picked.id);
    // Apart from `lines`: there a plan that isn't shown would move the others' looks.
    const options = this.named(isMissing ? [...plans, picked] : plans).map(({ id, label }) => ({ value: id, label }));
    return {
      label: this.transloco.translate('progress.sessionsVolume.plan'),
      options: [{ value: null, label: this.transloco.translate('progress.sessionsVolume.allPlans') }, ...options],
      value: picked?.id ?? null,
    };
  });
  // Filtered once each has its look, so a picked plan keeps its own.
  protected readonly lines = computed(() => this.named(this.plans()).filter(({ id }) => this.isShown(id)));
  protected readonly chart = computed(() => {
    const lines = this.lastAnswer()?.answer.lines;
    return lines
      ? Object.fromEntries(
          lines.filter(({ planId }) => this.isShown(planId)).map(({ planId, points }) => [planId, points]),
        )
      : null;
  });
  // One for each line shown that has one; none from an older API, whose answer lacks the field.
  protected readonly trends = computed((): readonly ChartTrend[] => {
    const trendsByPlan = new Map(this.lastAnswer()?.answer.lines.map(({ planId, trend }) => [planId, trend]));
    const lines = this.lines();
    return lines.flatMap((line) => {
      const trend = trendsByPlan.get(line.id);
      return trend ? [this.trendOf(line, trend, lines.length > 1)] : [];
    });
  });

  protected pickPlan(planId: string | null) {
    this.pickedPlan.update(
      (picked) => this.plans().find(({ id }) => id === planId) ?? (planId === null ? null : picked),
    );
  }

  private isShown(planId: string) {
    const picked = this.pickedPlan();
    return picked === null || picked.id === planId;
  }

  // By name in the language on screen, each with the look of its place.
  private named(plans: readonly NamedLine[]) {
    return namedLines(plans, this.languages.language(), (name) =>
      this.transloco.translate('progress.archived', { name }),
    );
  }

  private trendOf(line: ChartLine, { from, to }: SessionsVolumeTrendResponse, isNamed: boolean): ChartTrend {
    const language = this.languages.language();
    // An end below 0 is drawn there, so the line keeps its slope and is cut at 0, but nobody lifts less than 0 kg.
    const textOf = (end: SessionsVolumeTrendEndResponse) => formatWeightLifted(Math.max(0, end.weightLifted), language);
    const texts = { line: line.label, from: textOf(from), to: textOf(to) };
    return {
      id: line.id,
      label: this.transloco.translate(isNamed ? 'charts.trendOf' : 'charts.trend', texts),
      look: trendLook(line),
      from: { date: from.date, height: from.weightLifted },
      to: { date: to.date, height: to.weightLifted },
      sentence: this.transloco.translate(isNamed ? 'charts.trendOfSentence' : 'charts.trendSentence', texts),
    };
  }
}
