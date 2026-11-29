import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  ArchiveRoutineResponse,
  CreateRoutineResponse,
  GetRoutineResponse,
  RestoreRoutineResponse,
  type RoutineRequest,
  UpdateRoutineResponse,
} from '@workouterr/api-client';
import { firstValueFrom } from 'rxjs';

// The routine endpoints that change something, and one routine (finishing a session saves exercises into it); the
// list is the page's own `httpResource`. Each answers with the
// routine as the API saved it, checked against the contract, and rejects with the HttpErrorResponse (or the zod error
// for a response the contract doesn't allow). Reordering is an update: the PUT lists the same entries, with their
// IDs, in the new order.
@Injectable({ providedIn: 'root' })
export class RoutineApi {
  private readonly http = inject(HttpClient);

  async get(id: string) {
    return GetRoutineResponse.parse(await firstValueFrom(this.http.get(`/api/routines/${id}`)));
  }

  async create(request: RoutineRequest) {
    return CreateRoutineResponse.parse(await firstValueFrom(this.http.post('/api/routines', request)));
  }

  async update(id: string, request: RoutineRequest) {
    return UpdateRoutineResponse.parse(await firstValueFrom(this.http.put(`/api/routines/${id}`, request)));
  }

  async archive(id: string) {
    return ArchiveRoutineResponse.parse(await firstValueFrom(this.http.post(`/api/routines/${id}/archive`, null)));
  }

  async restore(id: string) {
    return RestoreRoutineResponse.parse(await firstValueFrom(this.http.post(`/api/routines/${id}/restore`, null)));
  }
}
