import { Component, computed, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { localDay } from '../../core/utils/format';
import { PageFooter } from '../../layout/page-footer/page-footer';
import { SidebarToggle } from '../../layout/sidebar-toggle/sidebar-toggle';
import { DistanceCard } from './distance-card/distance-card';
import { FitnessCard } from './fitness-card/fitness-card';
import { YearlyDistanceCard } from './yearly-distance-card/yearly-distance-card';
import { VolumeCard } from './volume-card/volume-card';

// Progress (project scope, Progress): fitness, fatigue and form, the volume of the chosen exercises over time, the
// distances of rides and of walks and runs, and of the rides in each year. Each card has its own request, so none waits
// for another or fails with it. The API works everything out on each request, so a history edit or a changed choice shows once the page opens again. The API takes this
// device's date from the page, read again when it is shown again: a page left open moves on to a new day.
@Component({
  host: { '(document:visibilitychange)': 'updateNow()' },
  imports: [DistanceCard, FitnessCard, PageFooter, SidebarToggle, TranslocoDirective, VolumeCard, YearlyDistanceCard],
  selector: 'app-progress',
  templateUrl: './progress.html',
})
export class Progress {
  private readonly now = signal(new Date());
  protected readonly today = computed(() => localDay(this.now()));

  protected updateNow() {
    this.now.set(new Date());
  }
}
