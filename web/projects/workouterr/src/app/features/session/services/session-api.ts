import { HttpClient, HttpErrorResponse, HttpStatusCode } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  GetExercisePrefillResponse,
  GetInProgressSessionResponse,
  GetSessionStartResponse,
  SaveSessionResponse,
  SessionConflictProblem,
  type SessionRequest,
} from '@workouterr/api-client';
import { firstValueFrom } from 'rxjs';

// The session endpoints the live screen uses. Each answer is checked against the contract; a call rejects with the
// HttpErrorResponse (or the zod error for a response the contract doesn't allow).
@Injectable({ providedIn: 'root' })
export class SessionApi {
  private readonly http = inject(HttpClient);

  // Each entry of the routine with its prefilled target and previous numbers.
  async getStart(routineId: string) {
    return GetSessionStartResponse.parse(await firstValueFrom(this.http.get(`/api/sessions/start/${routineId}`)));
  }

  // What a swapped or extra exercise starts from: its last time in any session, and that session's numbers.
  async getPrefill(exerciseId: string) {
    return GetExercisePrefillResponse.parse(await firstValueFrom(this.http.get(`/api/sessions/prefill/${exerciseId}`)));
  }

  // The session in progress, or null when there is none (a 204).
  async getInProgress() {
    const response = await firstValueFrom(this.http.get('/api/sessions/in-progress', { observe: 'response' }));
    return response.status === HttpStatusCode.NoContent ? null : GetInProgressSessionResponse.parse(response.body);
  }

  // The whole session, created on its first save; answers with it as stored, with its new version.
  async save(id: string, request: SessionRequest) {
    return SaveSessionResponse.parse(await firstValueFrom(this.http.put(`/api/sessions/${id}`, request)));
  }

  // Deletes the session if it still has this version (a 409 with the stored session if not). A session gone already
  // counts as deleted.
  async discard(id: string, version: number) {
    await firstValueFrom(this.http.delete(`/api/sessions/${id}`, { params: { version } }));
  }
}

// The 409 a save got (an older version, or another session in progress), with the stored session; null for any other
// error.
export function sessionConflict(error: unknown) {
  if (!(error instanceof HttpErrorResponse) || error.status !== HttpStatusCode.Conflict) {
    return null;
  }
  const problem = SessionConflictProblem.safeParse(error.error);
  return problem.success ? problem.data : null;
}
