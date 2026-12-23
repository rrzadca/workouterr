import { Component, computed, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { localDay } from '../../core/utils/format';
import { SidebarToggle } from '../../layout/sidebar-toggle/sidebar-toggle';
import { RecordsCard } from './records-card/records-card';
import { VolumeCard } from './volume-card/volume-card';

// Progress (project scope, Progress): the volume of the chosen exercises over time, and every exercise's best record.
// Each card has its own requests, so neither waits for the other or fails with it. The API works both out on each
// request, so a history edit or a changed choice shows once the page opens again. The API takes this device's date from
// the page, read again when it is shown again: a page left open moves on to a new day.
@Component({
  host: { '(document:visibilitychange)': 'updateNow()' },
  imports: [RecordsCard, SidebarToggle, TranslocoDirective, VolumeCard],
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
