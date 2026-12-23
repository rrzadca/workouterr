import { Component, input, output } from '@angular/core';
import { DeferBlockBehavior, TestBed } from '@angular/core/testing';
import { LinesChart } from './lines-chart/lines-chart';
import { ChartCard } from './chart-card/chart-card';
import type { ChartLine, ChartPoint, ChartPoints, ChartScale } from './chart-line';

// What the specs of the cards on `ChartCard` share.

// Stands in for the drawing, which has its own spec. It shows the box it is given, as the drawing does.
@Component({ selector: 'app-lines-chart', templateUrl: './charts.testing.html' })
export class FakeLinesChart {
  readonly chart = input<ChartPoints<string, ChartPoint>>();
  readonly scale = input<ChartScale<ChartPoint>>();
  readonly lines = input<readonly ChartLine[]>();
  readonly markedDate = input<string | null>();
  readonly language = input<string>();
  readonly datePicked = output<string>();
  readonly dateHovered = output<string | null>();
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
