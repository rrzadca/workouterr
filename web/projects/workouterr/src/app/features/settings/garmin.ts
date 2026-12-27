import { HttpClient, httpResource } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  type GarminWeightImportFailure,
  GarminWeightImportProblem,
  GetGarminStatusResponse,
  ImportGarminWeightsResponse,
  SyncGarminResponse,
} from '@workouterr/api-client';
import { firstValueFrom } from 'rxjs';
import { conflictProblem, requestErrorKind, type RequestErrorKind } from '../../core/api/request-error';
import { AuthService } from '../../core/auth/auth';

// The account's Garmin connection (`project-scope.md`, Garmin), made by the owner on the server: `connection` is null
// for everyone else, and the Settings card stays hidden.
@Injectable({ providedIn: 'root' })
export class GarminService {
  private readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);

  readonly status = httpResource(() => (this.auth.currentUser() ? '/api/garmin/connection' : undefined), {
    parse: GetGarminStatusResponse.parse,
  });

  // Asks Garmin for new activities now and keeps the state the API answers with, a sync that failed included. Rejects
  // only when the request itself fails.
  async sync() {
    this.status.set(SyncGarminResponse.parse(await firstValueFrom(this.http.post('/api/garmin/sync', null))));
  }

  // Stores Garmin's weights in place of the account's on the same days, and answers how many. Rejects with the request's error; no weight
  // changed then (`weightImportFailure` says why).
  async importWeights() {
    return ImportGarminWeightsResponse.parse(await firstValueFrom(this.http.post('/api/garmin/weights/import', null)));
  }
}

// A failed import of the weights: a 409 carrying the API's reason, else any request's failure (null: nothing to show, as
// for a 401).
export function weightImportFailure(error: unknown): GarminWeightImportFailure | RequestErrorKind | null {
  return conflictProblem(error, GarminWeightImportProblem)?.reason ?? requestErrorKind(error);
}
