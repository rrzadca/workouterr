import { Component, input, model, output } from '@angular/core';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { type ComponentFixture, DeferBlockBehavior, TestBed } from '@angular/core/testing';
import { RadFormInputSelectHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-select/testing';
import { LinesChart } from './lines-chart/lines-chart';
import { ChartCard } from './chart-card/chart-card';
import type { ChartLine, ChartPoint, ChartPoints, ChartScale, ChartTrends, ValueAxis } from './chart-line';
import type { RecordingLine } from './recording-line';

// What the specs of the cards on `ChartCard` share.

// Stands in for the drawing, which has its own spec. It shows the box it is given, as the drawing does.
@Component({ selector: 'app-lines-chart', templateUrl: './charts.testing.html' })
export class FakeLinesChart {
  readonly chart = input<ChartPoints<string, ChartPoint>>();
  readonly scale = input<ChartScale<ChartPoint>>();
  readonly lines = input<readonly ChartLine[]>();
  readonly trend = input<ChartTrends>();
  readonly markedDate = input<string | null>();
  readonly language = input<string>();
  readonly datePicked = output<string>();
  readonly dateHovered = output<string | null>();
}

// Stands in for the drawing of a recording, which has its own spec. Override the component that shows it, as `useFakeLinesChart` does.
@Component({ selector: 'app-recording-line-chart', templateUrl: './charts.testing.html' })
export class FakeRecordingLineChart {
  readonly line = input.required<RecordingLine>();
  readonly colourToken = input.required<string>();
  readonly valueAxis = input.required<ValueAxis>();
  readonly averageHeight = input<number | null>(null);
  readonly formatValue = input.required<(value: number) => string>();
  readonly sideLabels = input.required<readonly string[]>();
  readonly markedSeconds = model.required<number | null>();
}

// The drawing's deferred block stays a placeholder until the spec renders it, and then holds the fake.
export async function useFakeLinesChart() {
  TestBed.configureTestingModule({ deferBlockBehavior: DeferBlockBehavior.Manual });
  TestBed.overrideComponent(ChartCard, {
    remove: { imports: [LinesChart] },
    add: { imports: [FakeLinesChart] },
  });
  // A component with a deferred block is overridden asynchronously.
  await TestBed.compileComponents();
}

// The colour and the marker beside each line's name, in the legend (`li`) or in the rows of the box.
export function markersByLine(element: HTMLElement, rows: string) {
  return Object.fromEntries(
    [...element.querySelectorAll(rows)].map((row) => {
      const name = row.querySelector('[data-part="line"]') ?? row;
      const marker = row.querySelector('app-line-marker svg')!;
      return [
        name.textContent!.trim(),
        {
          colourClass: /text-chart-[\w-]+/.exec(marker.getAttribute('class')!)?.[0],
          marker: marker.querySelector('path')!.getAttribute('d'),
        },
      ];
    }),
  );
}

// The select of the years, of the one card (`ancestor`, its selector) or the only one; null when there is none.
export function yearSelect(fixture: ComponentFixture<unknown>, ancestor?: string) {
  return selectOf(fixture, 'chart-years', ancestor);
}

// The select of what the chart shows (`ChartCard`'s `filter`), of the only card; null when there is none.
export function filterSelect(fixture: ComponentFixture<unknown>) {
  return selectOf(fixture, 'chart-filter');
}

function selectOf(fixture: ComponentFixture<unknown>, testId: string, ancestor?: string) {
  const selector = `[data-testid="${testId}"]`;
  return TestbedHarnessEnvironment.loader(fixture).getHarnessOrNull(
    RadFormInputSelectHarness.with(ancestor === undefined ? { selector } : { selector, ancestor }),
  );
}

// The names a select offers, in their order.
export async function optionsOf(select: RadFormInputSelectHarness) {
  await select.open();
  const names = await Promise.all((await select.getOptions()).map((option) => option.getText()));
  await select.close();
  return names;
}

// Picks a year, or "Year", as a user does. The page then asks for its points and isn't stable until they come, so nothing
// here waits for that.
export async function pickYear(fixture: ComponentFixture<unknown>, year: string, ancestor?: string) {
  const select = (await yearSelect(fixture, ancestor))!;
  await select.open();
  const [option] = await select.getOptions({ text: year });
  void option.click();
  await new Promise((resolve) => setTimeout(resolve));
  TestBed.tick();
}
