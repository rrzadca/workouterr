import type { Type } from '@angular/core';
import { DeferBlockState, TestBed } from '@angular/core/testing';
import type { BodyChartPeriod, BodyChartResponse } from '@workouterr/api-client';
import { screenOf } from '../../core/testing/page.testing';
import { FakeLinesChart } from '../charts/charts.testing';
import type { MeasuresChartCard } from './measures-chart-card/measures-chart-card';
import type { WeightChartCard } from './weight-chart-card/weight-chart-card';

// What the specs of the weight's card and the measures' share: both take the same inputs.

export interface ChartCardInputs {
  chart: BodyChartResponse | null;
  failed: boolean;
  loading: boolean;
  hasEntries: boolean;
}

export const chartPoint = (date: string, value: number, changePercent: number) => ({ date, value, changePercent });

export const emptyChart: BodyChartResponse = { weight: [], chest: [], arm: [], waist: [], leg: [] };

// On Thursday 17 December 2026, on 3 months.
export async function renderChartCard(
  card: Type<WeightChartCard | MeasuresChartCard>,
  inputs: Pick<ChartCardInputs, 'chart'> & Partial<ChartCardInputs>,
) {
  const fixture = TestBed.createComponent(card);
  const periods: BodyChartPeriod[] = [];
  let retries = 0;
  const all = {
    failed: false,
    loading: false,
    hasEntries: true,
    period: 'THREE_MONTHS',
    today: Date.UTC(2026, 11, 17),
    ...inputs,
  };
  for (const [name, value] of Object.entries(all)) {
    fixture.componentRef.setInput(name, value);
  }
  fixture.componentInstance.periodPicked.subscribe((period) => periods.push(period));
  fixture.componentInstance.retry.subscribe(() => retries++);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  const cells = (selector: string, cell: string) =>
    [...element.querySelectorAll(selector)].map((row) =>
      [...row.querySelectorAll(cell)].map((part) => part.textContent?.replace(/\s+/g, ' ').trim()),
    );
  return {
    ...screenOf(fixture),
    fixture,
    element,
    periods,
    retries: () => retries,
    text: () => element.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    legend: () => [...element.querySelectorAll('li')].map((line) => line.textContent?.trim()),
    // The box at the tapped date: its heading and its rows; null while there is none.
    box() {
      const box = element.querySelector('app-lines-chart [data-testid="chart-box"]');
      return (
        box && {
          heading: box.querySelector('[data-part="heading"]')?.textContent?.trim(),
          rows: cells('[data-testid="chart-box"] [data-row]', '[data-part]'),
        }
      );
    },
    tableRows: () => cells('tbody tr', 'th, td'),
    async drawing(state: DeferBlockState = DeferBlockState.Complete) {
      await (await fixture.getDeferBlocks())[0].render(state);
      await fixture.whenStable();
      return fixture.debugElement.query((node) => node.componentInstance instanceof FakeLinesChart)
        ?.componentInstance as FakeLinesChart;
    },
  };
}
