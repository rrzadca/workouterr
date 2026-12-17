import { Component, computed, input, output } from '@angular/core';
import { barHeights, type ChartBar } from '../progress-format';

// The bar chart of the progress page (docs/design/components/workout/VolumeChart.js): one bar per session, oldest on
// the left, the chosen one in the highlight colour. Each bar is a button that shows its session under the chart: the
// touch screen's tooltip. Bars keep a touch-sized width, so a long history scrolls sideways: the list runs newest
// first in a reversed row, which a browser opens scrolled to its start, the newest bar.
@Component({
  selector: 'app-progress-chart',
  templateUrl: './progress-chart.html',
})
export class ProgressChart {
  readonly bars = input.required<readonly ChartBar[]>();
  readonly chosenId = input.required<string | null>();
  readonly label = input.required<string>();
  readonly choose = output<string>();

  protected readonly newestFirst = computed(() => {
    const bars = this.bars();
    const heights = barHeights(bars);
    return bars.map((bar, index) => ({ bar, height: heights[index] })).reverse();
  });
}
