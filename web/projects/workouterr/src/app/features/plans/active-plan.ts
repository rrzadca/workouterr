import { HttpClient, httpResource } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { type ActivePlanRequest, GetActivePlanResponse } from '@workouterr/api-client';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../core/auth/auth';

// The active training plan with its rotation (project scope, Training plans): what the start page suggests from and the
// sidebar names. Loaded when someone logs in (null when no plan is active: the API's 204), and again on `reload()`,
// since the rotation moves with every finished session.
@Injectable({ providedIn: 'root' })
export class ActivePlanService {
  private readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);

  readonly activePlan = httpResource(() => (this.auth.currentUser() ? '/api/plans/active' : undefined), {
    // A 204 has no body, which arrives as null.
    parse: (body) => (body === null ? null : GetActivePlanResponse.parse(body)),
  });

  reload() {
    this.activePlan.reload();
  }

  // Makes the plan active (null: none), then loads it with its rotation. Rejects with the HttpErrorResponse: 404 for a
  // plan that is gone, 409 for an archived one (or another made active on another device at the same moment).
  async setActive(planId: string | null) {
    const request: ActivePlanRequest = { planId };
    await firstValueFrom(this.http.put('/api/plans/active', request));
    this.reload();
  }
}
