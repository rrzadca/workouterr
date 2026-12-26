import { httpResource } from '@angular/common/http';
import { Component, computed, linkedSignal, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { GetProgressYearsResponse } from '@workouterr/api-client';
import { localDay } from '../../core/utils/format';
import { isoDate } from '../../core/utils/week';
import { PageFooter } from '../../layout/page-footer/page-footer';
import { SidebarToggle } from '../../layout/sidebar-toggle/sidebar-toggle';
import { DistanceCard } from './distance-card/distance-card';
import { FitnessCard } from './fitness-card/fitness-card';
import { YearlyDistanceCard } from './yearly-distance-card/yearly-distance-card';
import { VolumeCard } from './volume-card/volume-card';

// Progress (project scope, Progress): fitness, fatigue and form, the volume of the chosen exercises over time, the
// distances of rides and of walks and runs, and of the rides in each year. Each card has its own request, so none waits
// for another or fails with it; the years to pick from are asked for once, here. The API works everything out on each request, so a history edit or a changed choice shows once the page opens again. The API takes this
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

  private readonly yearList = httpResource(
    () => ({ url: '/api/progress/years', params: { today: isoDate(this.today()) } }),
    { parse: GetProgressYearsResponse.parse },
  );
  // To pick from on the volume and the two charts of distances (task 96). The last list stays while a new day's loads.
  // Without one, when it can't be loaded either, they have no select and work with their periods.
  protected readonly years = linkedSignal<readonly number[] | null, readonly number[]>({
    source: () => (this.yearList.hasValue() ? this.yearList.value().years : null),
    computation: (years, previous) => years ?? previous?.value ?? [],
  });

  protected updateNow() {
    this.now.set(new Date());
  }
}
