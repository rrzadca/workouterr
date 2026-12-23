import { Component, computed, input } from '@angular/core';
import { type ChartLineName, chartLines } from '../chart-lines';

// The marker of one of the chart's lines, in its colour, as the legend and the box show it beside the line's name. Its
// size is the user's to set, with a class.
@Component({
  host: { class: 'block shrink-0' },
  selector: 'app-line-marker',
  templateUrl: './line-marker.html',
})
export class LineMarker {
  readonly line = input.required<ChartLineName>();
  protected readonly look = computed(() => chartLines[this.line()]);
}
