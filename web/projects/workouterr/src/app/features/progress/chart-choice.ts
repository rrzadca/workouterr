import type { HttpResourceRef } from '@angular/common/http';
import { computed, linkedSignal, signal, type Signal, type WritableSignal } from '@angular/core';
import type { ChartPeriod } from '@workouterr/api-client';

// What a chart with the select of years shows (project scope, Progress, Picking a year): a period back from today, or a
// calendar year. Each card has its own, forgotten with the card. The fitness chart has no years to pick, only a period.
export class ChartChoice {
  private readonly pickedPeriod: WritableSignal<ChartPeriod>;
  private readonly pickedYear = signal<number | null>(null);

  // While a year is picked, the one to go back to.
  readonly period: Signal<ChartPeriod>;
  readonly year = this.pickedYear.asReadonly();
  // The request's: the API takes one of the two.
  readonly params = computed((): { period: ChartPeriod } | { year: number } => {
    const year = this.year();
    return year === null ? { period: this.period() } : { year };
  });

  // No default: each chart says what it opens on.
  constructor(firstPeriod: ChartPeriod) {
    this.pickedPeriod = signal(firstPeriod);
    this.period = this.pickedPeriod.asReadonly();
  }

  pickPeriod(period: ChartPeriod) {
    this.pickedPeriod.set(period);
    this.pickedYear.set(null);
  }

  // Null goes back to the period.
  pickYear(year: number | null) {
    this.pickedYear.set(year);
  }
}

// An answer with the year it was for, null for a period's.
export interface AnswerInTime<Answer> {
  readonly answer: Answer;
  readonly year: number | null;
}

// The last answer to a chart's request, null until the first: a resource forgets its value when its request changes, and
// the old lines stay until the new ones come. Its year is the one on screen, not the one that loads.
export function lastAnswerOf<Answer>(
  resource: HttpResourceRef<Answer | undefined>,
  choice: ChartChoice,
): Signal<AnswerInTime<Answer> | null> {
  return linkedSignal<AnswerInTime<Answer> | null, AnswerInTime<Answer> | null>({
    source: () => (resource.hasValue() ? { answer: resource.value() as Answer, year: choice.year() } : null),
    computation: (current, previous) => current ?? previous?.value ?? null,
  });
}
