import { Component, computed, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { formatClock } from '../../../core/utils/format';
import { restAdjustSeconds, RestTimer } from '../services/rest-timer';

// The rest in progress beside the exercises (docs/design/components/workout/RestTimer.js): time left, a bar that
// empties, −15 s / +15 s and skip (no pause, project scope). Without a rest, a line saying when one starts.
@Component({
  imports: [RadButton, RadIcon, TranslocoDirective],
  selector: 'app-rest-timer-card',
  templateUrl: './rest-timer-card.html',
})
export class RestTimerCard {
  protected readonly restTimer = inject(RestTimer);

  protected readonly adjustSeconds = restAdjustSeconds;

  protected readonly remaining = computed(() => formatClock(this.restTimer.remainingSeconds()));
  protected readonly percentLeft = computed(() => {
    const rest = this.restTimer.rest();
    return rest ? Math.min(100, (this.restTimer.remainingSeconds() / rest.totalSeconds) * 100) : 0;
  });
}
