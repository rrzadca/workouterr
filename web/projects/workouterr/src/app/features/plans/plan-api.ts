import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  ArchivePlanResponse,
  CreatePlanResponse,
  type PlanRequest,
  RestorePlanResponse,
  UpdatePlanResponse,
} from '@workouterr/api-client';
import { firstValueFrom } from 'rxjs';

// The plan endpoints that change a plan; the lists and rotations are the pages' own `httpResource`s, and the active
// plan is `ActivePlanService`'s. Each answers with the plan as the API saved it, checked against the contract, and
// rejects with the HttpErrorResponse (or the zod error for a response the contract doesn't allow). Reordering is an
// update: the PUT lists the same entries, with their IDs, in the new order.
@Injectable({ providedIn: 'root' })
export class PlanApi {
  private readonly http = inject(HttpClient);

  async create(request: PlanRequest) {
    return CreatePlanResponse.parse(await firstValueFrom(this.http.post('/api/plans', request)));
  }

  async update(id: string, request: PlanRequest) {
    return UpdatePlanResponse.parse(await firstValueFrom(this.http.put(`/api/plans/${id}`, request)));
  }

  async archive(id: string) {
    return ArchivePlanResponse.parse(await firstValueFrom(this.http.post(`/api/plans/${id}/archive`, null)));
  }

  async restore(id: string) {
    return RestorePlanResponse.parse(await firstValueFrom(this.http.post(`/api/plans/${id}/restore`, null)));
  }
}
